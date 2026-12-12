import React, { useEffect, useMemo, useState } from 'react';
import { Banknote, Edit3, Plus, Save, Trash2, X } from 'lucide-react';
import api from '../../config/api';
import type { ConsorcioAdelanto, TareaConsorcio } from '../../types';
import {
  calcSaldoPorCobrar,
  formatPresupuesto,
  sumAdelantos,
} from '../../utils/consorcioBudget';
import { getErrorMessage } from '../../utils/errorMessage';
import { showError, showSuccess } from '../../utils/toastUtils';

type AdelantoDraft = {
  key: string;
  concepto: string;
  importe: string;
  fecha: string;
  observaciones: string;
};

type Props = {
  task: TareaConsorcio;
  canEdit: boolean;
  onUpdated: (tarea: TareaConsorcio) => void;
};

const newKey = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const toDraft = (a: ConsorcioAdelanto, idx: number): AdelantoDraft => ({
  key: a._id || `a-${idx}-${newKey()}`,
  concepto: a.concepto || '',
  importe: a.importe != null ? String(a.importe) : '0',
  fecha: a.fecha || '',
  observaciones: a.observaciones || '',
});

const emptyAdelanto = (): AdelantoDraft => ({
  key: newKey(),
  concepto: '',
  importe: '0',
  fecha: new Date().toISOString().slice(0, 10),
  observaciones: '',
});

const inputCls =
  'w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm';

const formatFecha = (fecha: string) => {
  if (!fecha) return null;
  try {
    const d = new Date(fecha.includes('T') ? fecha : `${fecha}T12:00:00`);
    if (Number.isNaN(d.getTime())) return fecha;
    return d.toLocaleDateString('es-AR');
  } catch {
    return fecha;
  }
};

const TareaConsorcioCobranzasTab: React.FC<Props> = ({ task, canEdit, onUpdated }) => {
  const [rows, setRows] = useState<AdelantoDraft[]>([]);
  const [editingKeys, setEditingKeys] = useState<Set<string>>(() => new Set());
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setRows((task.adelantos || []).map(toDraft));
    setEditingKeys(new Set());
    setDirty(false);
  }, [task._id, task.adelantos]);

  const markDirty = () => setDirty(true);

  const startEdit = (key: string) => {
    if (!canEdit) return;
    setEditingKeys((prev) => new Set(prev).add(key));
  };

  const stopEdit = (key: string) => {
    setEditingKeys((prev) => {
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  };

  const isEditing = (key: string) => canEdit && editingKeys.has(key);

  const updateRow = (key: string, patch: Partial<AdelantoDraft>) => {
    markDirty();
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const addRow = () => {
    if (!canEdit) return;
    const row = emptyAdelanto();
    setRows((prev) => [...prev, row]);
    setEditingKeys((prev) => new Set(prev).add(row.key));
    markDirty();
  };

  const removeRow = (key: string) => {
    markDirty();
    setRows((prev) => prev.filter((row) => row.key !== key));
    stopEdit(key);
  };

  const payload = useMemo(
    () =>
      rows.map((r, orden) => ({
        concepto: r.concepto.trim(),
        importe: Number(r.importe) || 0,
        fecha: r.fecha.trim(),
        observaciones: r.observaciones.trim(),
        orden,
      })),
    [rows]
  );

  const presupuesto = Number(task.precio) || 0;
  const totalAdelantos = sumAdelantos(payload);
  const saldo = calcSaldoPorCobrar(presupuesto, totalAdelantos);
  const showSave = canEdit && (dirty || editingKeys.size > 0);

  const handleSave = async () => {
    for (const r of payload) {
      if (!r.concepto) {
        showError('Cada adelanto necesita un concepto');
        return;
      }
    }
    setSaving(true);
    try {
      const res = await api.put(`/tareas-consorcio/${task._id}/cobranzas`, {
        adelantos: payload,
      });
      onUpdated(res.data.tarea);
      setEditingKeys(new Set());
      setDirty(false);
      showSuccess(res.data.message || 'Cobranzas guardadas');
    } catch (err) {
      showError(getErrorMessage(err, 'No se pudieron guardar las cobranzas'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500">Presupuesto</p>
          <p className="text-xl font-semibold text-slate-900 dark:text-white">
            {formatPresupuesto(presupuesto)}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500">Total adelantos / cobrado</p>
          <p className="text-xl font-semibold text-slate-900 dark:text-white">
            {formatPresupuesto(totalAdelantos)}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500">Saldo por cobrar</p>
          <p
            className={`text-xl font-semibold ${
              saldo > 0
                ? 'text-amber-700 dark:text-amber-300'
                : saldo < 0
                  ? 'text-blue-700 dark:text-blue-300'
                  : 'text-green-700 dark:text-green-400'
            }`}
          >
            {formatPresupuesto(saldo)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Presupuesto − adelantos (en vivo)</p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Adelantos y cobros</h3>
        <div className="flex gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={addRow}
              className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-700"
            >
              <Plus className="h-4 w-4" />
              Agregar
            </button>
          )}
          {showSave && (
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Guardando…' : 'Guardar'}
            </button>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">No hay adelantos cargados.</p>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => {
            const editing = isEditing(r.key);
            if (!editing) {
              const fechaLabel = formatFecha(r.fecha);
              return (
                <div
                  key={r.key}
                  className="rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-gradient-to-r from-emerald-50 to-white dark:from-emerald-950/35 dark:to-slate-800 shadow-sm overflow-hidden"
                >
                  <div className="flex flex-wrap items-stretch gap-3 border-l-4 border-emerald-500">
                    <div className="flex items-start gap-3 min-w-0 flex-1 px-4 py-3.5">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300">
                        <Banknote className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
                          {r.concepto || 'Sin concepto'}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {fechaLabel ? (
                            <span className="inline-flex rounded-full bg-emerald-100/90 dark:bg-emerald-900/40 px-2.5 py-0.5 text-xs font-medium text-emerald-900 dark:text-emerald-200">
                              {fechaLabel}
                            </span>
                          ) : null}
                          {r.observaciones ? (
                            <span className="inline-flex rounded-full bg-slate-100 dark:bg-slate-700/80 px-2.5 py-0.5 text-xs text-slate-600 dark:text-slate-300 truncate max-w-full">
                              {r.observaciones}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 px-4 py-3.5 sm:border-l border-emerald-100 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-950/20">
                      <span className="text-lg font-bold tabular-nums text-emerald-800 dark:text-emerald-200">
                        {formatPresupuesto(Number(r.importe) || 0)}
                      </span>
                      {canEdit && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(r.key)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-emerald-900 dark:text-emerald-200 bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/40"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => removeRow(r.key)}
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
                key={r.key}
                className="rounded-xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-800 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                    Editando adelanto
                  </p>
                  <button
                    type="button"
                    onClick={() => stopEdit(r.key)}
                    className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                    Cerrar edición
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-500 mb-1">Concepto</label>
                    <input
                      value={r.concepto}
                      onChange={(e) => updateRow(r.key, { concepto: e.target.value })}
                      className={inputCls}
                      placeholder="Ej: Adelanto 50%"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Importe</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={r.importe}
                      onChange={(e) => updateRow(r.key, { importe: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Fecha</label>
                    <input
                      type="date"
                      value={r.fecha}
                      onChange={(e) => updateRow(r.key, { fecha: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div className="md:col-span-2 xl:col-span-3">
                    <label className="block text-xs font-medium text-slate-500 mb-1">Observaciones</label>
                    <input
                      value={r.observaciones}
                      onChange={(e) => updateRow(r.key, { observaciones: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div className="flex items-end justify-end">
                    <button
                      type="button"
                      onClick={() => removeRow(r.key)}
                      className="inline-flex items-center gap-1 text-sm text-red-600"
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
    </div>
  );
};

export default TareaConsorcioCobranzasTab;
