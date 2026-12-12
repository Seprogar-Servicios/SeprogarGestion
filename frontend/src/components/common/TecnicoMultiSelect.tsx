import React, { useMemo, useState } from 'react';
import { Search, X, Check } from 'lucide-react';
import type { User } from '../../types';

type Props = {
  users: User[];
  value: string[];
  onChange: (ids: string[]) => void;
  label?: string;
  hint?: string;
  className?: string;
  /** Si es 1, actúa como selector único (mano de obra). */
  maxSelected?: number;
};

const isTecnico = (u: User) => u.rol === 'usuario' || u.rol === 'tecnico';

const TecnicoMultiSelect: React.FC<Props> = ({
  users,
  value,
  onChange,
  label = 'Técnicos asignados',
  hint = 'Podés buscar por nombre y asignar uno o varios.',
  className = '',
  maxSelected,
}) => {
  const [query, setQuery] = useState('');
  const single = maxSelected === 1;

  const tecnicos = useMemo(
    () =>
      (users || [])
        .filter(isTecnico)
        .slice()
        .sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es')),
    [users]
  );

  const selectedSet = useMemo(() => new Set(value), [value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tecnicos;
    return tecnicos.filter((u) => {
      const hay = `${u.nombre || ''} ${u.localidad || ''} ${u.email || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [tecnicos, query]);

  const selectedUsers = useMemo(
    () => value.map((id) => tecnicos.find((t) => t._id === id)).filter(Boolean) as User[],
    [value, tecnicos]
  );

  const toggle = (id: string) => {
    if (selectedSet.has(id)) {
      onChange(value.filter((x) => x !== id));
      return;
    }
    if (single) {
      onChange([id]);
      return;
    }
    if (typeof maxSelected === 'number' && value.length >= maxSelected) {
      onChange([...value.slice(0, maxSelected - 1), id]);
      return;
    }
    onChange([...value, id]);
  };

  const remove = (id: string) => onChange(value.filter((x) => x !== id));

  return (
    <div className={className}>
      {label ? (
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
          {label}
        </label>
      ) : null}

      {selectedUsers.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {selectedUsers.map((u) => (
            <span
              key={u._id}
              className="inline-flex items-center gap-1 max-w-full rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200 px-2.5 py-1 text-xs font-medium"
            >
              <span className="truncate">{u.nombre}</span>
              <button
                type="button"
                onClick={() => remove(u._id)}
                className="shrink-0 rounded-full p-0.5 hover:bg-blue-200/80 dark:hover:bg-blue-800"
                aria-label={`Quitar ${u.nombre}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="relative mb-2">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={single ? 'Buscar técnico por nombre…' : 'Buscar técnico por nombre…'}
          className="w-full pl-9 pr-3 py-2.5 rounded-lg border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500"
        />
      </div>

      <div className="max-h-44 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 divide-y divide-gray-100 dark:divide-gray-700">
        {filtered.length === 0 ? (
          <p className="px-3 py-3 text-sm text-gray-500 dark:text-gray-400">
            {tecnicos.length === 0 ? 'No hay técnicos cargados.' : 'Sin coincidencias.'}
          </p>
        ) : (
          filtered.map((u) => {
            const checked = selectedSet.has(u._id);
            return (
              <button
                key={u._id}
                type="button"
                onClick={() => toggle(u._id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-left text-sm transition-colors ${
                  checked
                    ? 'bg-blue-50 dark:bg-blue-900/20'
                    : 'hover:bg-gray-50 dark:hover:bg-gray-700/50'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                    single ? 'rounded-full' : ''
                  } ${
                    checked
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'border-gray-300 dark:border-gray-500'
                  }`}
                >
                  {checked ? <Check className="h-3.5 w-3.5" /> : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-gray-900 dark:text-white truncate">
                    {u.nombre}
                  </span>
                  {u.localidad ? (
                    <span className="block text-xs text-gray-500 dark:text-gray-400 truncate">
                      {u.localidad}
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })
        )}
      </div>

      {hint ? <p className="mt-1 text-[11px] text-gray-400">{hint}</p> : null}
    </div>
  );
};

export default TecnicoMultiSelect;
