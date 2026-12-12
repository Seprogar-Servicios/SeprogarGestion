import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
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

const TareaConsorcioCobranzasTab: React.FC<Props> = ({ task, canEdit, onUpdated }) => {
  const [rows, setRows] = useState<AdelantoDraft[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setRows((task.adelantos || []).map(toDraft));
  }, [task._id, task.adelantos]);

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
          <p className="text-xs text-slate-500 mt-1">Presupuesto − adelantos (se actualiza al editar)</p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Adelantos y cobros</h3>
        <div className="flex gap-2">
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setRows((prev) => [...prev, emptyAdelanto()])}
                className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-700"
              >
                <Plus className="h-4 w-4" />
                Agregar
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Guardando…' : 'Guardar'}
              </button>
            </>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">No hay adelantos cargados.</p>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <div
              key={r.key}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3"
            >
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-500 mb-1">Concepto</label>
                {canEdit ? (
                  <input
                    value={r.concepto}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((row) =>
                          row.key === r.key ? { ...row, concepto: e.target.value } : row
                        )
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm"
                    placeholder="Ej: Adelanto 50%"
                  />
                ) : (
                  <p className="text-sm text-slate-900 dark:text-white">{r.concepto || '—'}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Importe</label>
                {canEdit ? (
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={r.importe}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((row) =>
                          row.key === r.key ? { ...row, importe: e.target.value } : row
                        )
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm"
                  />
                ) : (
                  <p className="text-sm text-slate-900 dark:text-white">
                    {formatPresupuesto(Number(r.importe) || 0)}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Fecha</label>
                {canEdit ? (
                  <input
                    type="date"
                    value={r.fecha}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((row) =>
                          row.key === r.key ? { ...row, fecha: e.target.value } : row
                        )
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm"
                  />
                ) : (
                  <p className="text-sm text-slate-900 dark:text-white">{r.fecha || '—'}</p>
                )}
              </div>
              <div className="md:col-span-2 xl:col-span-3">
                <label className="block text-xs font-medium text-slate-500 mb-1">Observaciones</label>
                {canEdit ? (
                  <input
                    value={r.observaciones}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((row) =>
                          row.key === r.key ? { ...row, observaciones: e.target.value } : row
                        )
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm"
                  />
                ) : (
                  <p className="text-sm text-slate-900 dark:text-white">{r.observaciones || '—'}</p>
                )}
              </div>
              {canEdit && (
                <div className="flex items-end justify-end">
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.filter((row) => row.key !== r.key))}
                    className="inline-flex items-center gap-1 text-sm text-red-600"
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
    </div>
  );
};

export default TareaConsorcioCobranzasTab;
