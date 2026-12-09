import { useCallback, useMemo, useState } from 'react';

export type SortDir = 'asc' | 'desc';

type SortState<K extends string> = {
  key: K;
  dir: SortDir;
};

function readSessionSort<K extends string>(
  storageKey: string,
  defaultKey: K,
  defaultDir: SortDir,
  allowedKeys: readonly K[]
): SortState<K> {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return { key: defaultKey, dir: defaultDir };
    const parsed = JSON.parse(raw) as Partial<SortState<K>>;
    const key = allowedKeys.includes(parsed.key as K) ? (parsed.key as K) : defaultKey;
    const dir: SortDir = parsed.dir === 'desc' ? 'desc' : 'asc';
    return { key, dir };
  } catch {
    return { key: defaultKey, dir: defaultDir };
  }
}

function writeSessionSort<K extends string>(storageKey: string, state: SortState<K>) {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // ignore quota / private mode
  }
}

export function compareSortValues(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;

  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }

  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return Number(a) - Number(b);
  }

  const da = a instanceof Date ? a : typeof a === 'string' && /^\d{4}-\d{2}-\d{2}/.test(a) ? new Date(a) : null;
  const db = b instanceof Date ? b : typeof b === 'string' && /^\d{4}-\d{2}-\d{2}/.test(b) ? new Date(b) : null;
  if (da && db && !Number.isNaN(da.getTime()) && !Number.isNaN(db.getTime())) {
    return da.getTime() - db.getTime();
  }

  return String(a).localeCompare(String(b), 'es', { sensitivity: 'base', numeric: true });
}

export function sortItemsBy<T, K extends string>(
  items: T[],
  key: K,
  dir: SortDir,
  getters: Record<K, (item: T) => unknown>
): T[] {
  const getter = getters[key];
  if (!getter) return items;
  const copy = [...items];
  copy.sort((a, b) => {
    const cmp = compareSortValues(getter(a), getter(b));
    return dir === 'asc' ? cmp : -cmp;
  });
  return copy;
}

type UseSessionSortOptions<T, K extends string> = {
  storageKey: string;
  defaultKey: K;
  defaultDir?: SortDir;
  items: T[];
  getters: Record<K, (item: T) => unknown>;
};

export function useSessionSort<T, K extends string>({
  storageKey,
  defaultKey,
  defaultDir = 'asc',
  items,
  getters,
}: UseSessionSortOptions<T, K>) {
  const allowedKeys = useMemo(() => Object.keys(getters) as K[], [getters]);
  const [state, setState] = useState<SortState<K>>(() =>
    readSessionSort(storageKey, defaultKey, defaultDir, allowedKeys)
  );

  const setSortKey = useCallback(
    (key: K) => {
      setState((prev) => {
        const next: SortState<K> = { key, dir: prev.key === key ? prev.dir : 'asc' };
        writeSessionSort(storageKey, next);
        return next;
      });
    },
    [storageKey]
  );

  const toggleDir = useCallback(() => {
    setState((prev) => {
      const next: SortState<K> = { key: prev.key, dir: prev.dir === 'asc' ? 'desc' : 'asc' };
      writeSessionSort(storageKey, next);
      return next;
    });
  }, [storageKey]);

  const setSort = useCallback(
    (key: K, dir?: SortDir) => {
      setState((prev) => {
        const next: SortState<K> = {
          key,
          dir: dir ?? (prev.key === key ? prev.dir : 'asc'),
        };
        writeSessionSort(storageKey, next);
        return next;
      });
    },
    [storageKey]
  );

  const sortedItems = useMemo(
    () => sortItemsBy(items, state.key, state.dir, getters),
    [items, getters, state.key, state.dir]
  );

  return {
    sortKey: state.key,
    sortDir: state.dir,
    setSortKey,
    setSort,
    toggleDir,
    sortedItems,
  };
}
