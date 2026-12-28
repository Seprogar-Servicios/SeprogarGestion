import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

export type OpcionBusqueda = {
  value: string;
  label: string;
  detalle?: string;
};

export function etiquetaPersona(persona: { nombre?: string; apellido?: string }): string {
  return [persona.nombre, persona.apellido].filter(Boolean).join(' ').trim();
}

type Comun = {
  options: OpcionBusqueda[];
  placeholder?: string;
  emptyLabel?: string;
  emptyText?: string;
  id?: string;
  sepiTarget?: string;
  listClassName?: string;
  inputClassName?: string;
  disabled?: boolean;
  /** En filtros de página: solo el buscador. Las coincidencias aparecen al escribir. */
  compact?: boolean;
};

type Unico = Comun & {
  multiple?: false;
  value: string;
  onChange: (value: string) => void;
};

type Varios = Comun & {
  multiple: true;
  value: string[];
  onChange: (value: string[]) => void;
};

const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const ListaBusqueda: React.FC<Unico | Varios> = (props) => {
  const {
    options,
    placeholder = 'Buscar por nombre',
    emptyLabel,
    emptyText = 'No hay coincidencias con ese nombre.',
    id,
    sepiTarget,
    listClassName = 'max-h-40',
    inputClassName = '',
    disabled = false,
    compact = false,
  } = props;
  const [query, setQuery] = useState('');
  const [abierto, setAbierto] = useState(false);
  const [editando, setEditando] = useState(false);
  const raizRef = useRef<HTMLDivElement>(null);

  const seleccionUnica = !props.multiple && props.value
    ? options.find((opcion) => opcion.value === props.value)
    : undefined;

  const visibles = useMemo(() => {
    const q = normalizar(query.trim());
    if (!q) return compact ? [] : options;
    return options.filter((opcion) => {
      if (!compact) {
        const seleccionada = props.multiple
          ? props.value.includes(opcion.value)
          : opcion.value === props.value;
        if (seleccionada) return true;
      }
      const texto = normalizar(`${opcion.label} ${opcion.detalle || ''}`);
      return texto.includes(q);
    });
  }, [options, query, compact, props.multiple, props.value]);

  useEffect(() => {
    if (!compact) return;
    const cerrar = (event: MouseEvent) => {
      if (!raizRef.current?.contains(event.target as Node)) {
        setAbierto(false);
        setEditando(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', cerrar);
    return () => document.removeEventListener('mousedown', cerrar);
  }, [compact]);

  const elegir = (valor: string) => {
    if (disabled) return;
    if (props.multiple) {
      const marcado = props.value.includes(valor);
      props.onChange(
        marcado ? props.value.filter((item) => item !== valor) : [...props.value, valor]
      );
      if (compact) setQuery('');
      return;
    }
    props.onChange(valor);
    if (compact) {
      setQuery('');
      setAbierto(false);
      setEditando(false);
    }
  };

  const limpiar = () => {
    setQuery('');
    if (!props.multiple) props.onChange('');
    setAbierto(false);
    setEditando(false);
  };

  const mostrarVacio = Boolean(emptyLabel) && !query.trim() && !compact;
  const valorInput =
    compact && !props.multiple && !editando
      ? seleccionUnica?.label || ''
      : query;
  const consultaActiva = compact && !props.multiple && seleccionUnica && query === seleccionUnica.label
    ? ''
    : query;
  const mostrarLista = compact ? abierto && consultaActiva.trim().length > 0 : true;

  const lista = (
    <div
      className={`overflow-y-auto rounded-lg border border-slate-300 bg-white dark:border-slate-600 dark:bg-gray-800 ${
        compact
          ? 'absolute left-0 right-0 z-30 mt-1 max-h-48 shadow-lg'
          : `mt-2 ${listClassName}`
      }`}
    >
      {mostrarVacio && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            if (!props.multiple) props.onChange('');
          }}
          className={`flex w-full items-center px-3 py-2 text-left text-sm ${
            !props.multiple && props.value === ''
              ? 'bg-sky-50 text-sky-900 dark:bg-sky-900/30 dark:text-sky-100'
              : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-700'
          }`}
        >
          {emptyLabel}
        </button>
      )}
      {visibles.length === 0 && !mostrarVacio ? (
        <p className="px-3 py-3 text-xs text-slate-500">
          {options.length === 0 ? 'No hay opciones cargadas.' : emptyText}
        </p>
      ) : (
        visibles.map((opcion) => {
          const marcado = props.multiple
            ? props.value.includes(opcion.value)
            : props.value === opcion.value;
          return (
            <button
              key={opcion.value}
              type="button"
              disabled={disabled}
              onClick={() => elegir(opcion.value)}
              className={`flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left text-sm ${
                marcado
                  ? 'bg-sky-50 text-sky-900 dark:bg-sky-900/30 dark:text-sky-100'
                  : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {props.multiple ? (
                <input
                  type="checkbox"
                  readOnly
                  checked={marcado}
                  tabIndex={-1}
                  className="h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600"
                />
              ) : null}
              <span className="min-w-0">
                <span className="block truncate">{opcion.label}</span>
                {opcion.detalle ? (
                  <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                    {opcion.detalle}
                  </span>
                ) : null}
              </span>
            </button>
          );
        })
      )}
    </div>
  );

  return (
    <div ref={raizRef} className="relative" data-sepi-target={sepiTarget}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          id={id}
          type="search"
          value={valorInput}
          disabled={disabled}
          onFocus={() => {
            if (!compact) return;
            setAbierto(true);
            setEditando(true);
            setQuery(!props.multiple ? seleccionUnica?.label || '' : '');
          }}
          onChange={(e) => {
            const texto = e.target.value;
            setQuery(texto);
            if (compact) setAbierto(true);
            if (compact && !props.multiple && !texto.trim()) props.onChange('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (compact && visibles[0]) elegir(visibles[0].value);
            }
            if (e.key === 'Escape' && compact) {
              setAbierto(false);
              setEditando(false);
              setQuery('');
            }
          }}
          placeholder={compact && emptyLabel ? emptyLabel : placeholder}
          autoComplete="off"
          className={`w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-8 text-sm text-slate-900 dark:border-slate-600 dark:bg-gray-700 dark:text-white ${inputClassName}`}
        />
        {compact && ((!props.multiple && props.value) || query) ? (
          <button
            type="button"
            onClick={limpiar}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            aria-label="Limpiar búsqueda"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>
      {mostrarLista ? lista : null}
      {compact && props.multiple && props.value.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {props.value.map((valor) => {
            const opcion = options.find((item) => item.value === valor);
            return (
              <span
                key={valor}
                className="inline-flex max-w-full items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] text-sky-800 dark:bg-sky-900/30 dark:text-sky-100"
              >
                <span className="truncate">{opcion?.label || valor}</span>
                <button
                  type="button"
                  onClick={() =>
                    props.onChange(props.value.filter((item) => item !== valor))
                  }
                  aria-label={`Quitar ${opcion?.label || valor}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            );
          })}
        </div>
      ) : null}
      {!compact && !props.multiple && props.value ? (
        <p className="mt-1 text-[11px] text-slate-500">
          Seleccionado: {seleccionUnica?.label || props.value}
        </p>
      ) : null}
      {!compact && props.multiple && props.value.length > 0 ? (
        <p className="mt-1 text-[11px] text-slate-500">
          {props.value.length} seleccionado{props.value.length === 1 ? '' : 's'}
        </p>
      ) : null}
    </div>
  );
};

export default ListaBusqueda;
