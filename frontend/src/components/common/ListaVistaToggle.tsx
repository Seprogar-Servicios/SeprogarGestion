import { AlignJustify, LayoutGrid, List } from 'lucide-react';
import type { ListaVista } from '../../hooks/useListaVista';

const OPCIONES: Array<{ id: ListaVista; label: string; icon: typeof List }> = [
  { id: 'lista', label: 'Lista', icon: List },
  { id: 'tarjetas', label: 'Tarjetas', icon: LayoutGrid },
  { id: 'compacta', label: 'Compacta', icon: AlignJustify },
];

const ListaVistaToggle = ({
  vista,
  onChange,
}: {
  vista: ListaVista;
  onChange: (vista: ListaVista) => void;
}) => (
  <div
    className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900/40 p-0.5"
    role="group"
    aria-label="Forma de ver la lista"
  >
    {OPCIONES.map(({ id, label, icon: Icon }) => {
      const activa = vista === id;
      return (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          aria-pressed={activa}
          title={label}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
            activa
              ? 'bg-white dark:bg-slate-700 text-blue-700 dark:text-blue-300 shadow-sm'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Icon className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{label}</span>
        </button>
      );
    })}
  </div>
);

export default ListaVistaToggle;
