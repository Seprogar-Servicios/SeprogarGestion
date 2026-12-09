import React from 'react';
import { ArrowDownAZ, ArrowUpAZ } from 'lucide-react';
import type { SortDir } from '../../hooks/useSessionSort';

export type SortOption<K extends string> = {
  value: K;
  label: string;
};

type SessionSortControlsProps<K extends string> = {
  label?: string;
  options: SortOption<K>[];
  sortKey: K;
  sortDir: SortDir;
  onSortKeyChange: (key: K) => void;
  onToggleDir: () => void;
  className?: string;
};

function SessionSortControls<K extends string>({
  label = 'Ordenar por',
  options,
  sortKey,
  sortDir,
  onSortKeyChange,
  onToggleDir,
  className = '',
}: SessionSortControlsProps<K>) {
  return (
    <div className={`w-full md:w-auto ${className}`}>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
        {label}
      </label>
      <div className="flex gap-2">
        <select
          value={sortKey}
          onChange={(e) => onSortKeyChange(e.target.value as K)}
          className="flex-1 md:w-44 border border-gray-300 dark:border-gray-600 rounded-md px-3 py-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors duration-200"
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onToggleDir}
          title={sortDir === 'asc' ? 'Ascendente (A→Z)' : 'Descendente (Z→A)'}
          aria-label={sortDir === 'asc' ? 'Cambiar a descendente' : 'Cambiar a ascendente'}
          className="inline-flex items-center justify-center px-3 py-2 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors"
        >
          {sortDir === 'asc' ? (
            <ArrowDownAZ className="h-4 w-4" />
          ) : (
            <ArrowUpAZ className="h-4 w-4" />
          )}
        </button>
      </div>
    </div>
  );
}

export default SessionSortControls;
