import type {
  ConsorcioAdelanto,
  ConsorcioDesgloseGasto,
  ConsorcioDesgloseTrabajo,
  TareaConsorcio,
} from '../types';

export const bordeEstadoConsorcio = (estado: string) => {
  if (estado === 'completada' || estado === 'PAGADO' || estado === 'FACTURADO') return '4px solid #22c55e';
  if (estado === 'en_progreso') return '4px solid #3b82f6';
  if (estado === 'cancelada') return '4px solid #ef4444';
  if (estado === 'PENDIENTE_PAGO' || estado === 'pendiente_pago') return '4px solid #a855f7';
  return '4px solid #f59e0b';
};

export const fechaConsorcioCorta = (fecha?: string | null) => {
  if (!fecha) return 'Sin fecha';
  const m = String(fecha).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return String(fecha);
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

export const formatPresupuesto = (value?: number | null) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return '$0,00';
  return n.toLocaleString('es-AR', {
    style: 'currency',
    currency: 'ARS',
    minimumFractionDigits: 2,
  });
};

export const roundMoney = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export const sumDesglose = (
  trabajos: Array<Pick<ConsorcioDesgloseTrabajo, 'importe'>> = [],
  gastos: Array<Pick<ConsorcioDesgloseGasto, 'importe'>> = []
) =>
  roundMoney(
    trabajos.reduce((acc, t) => acc + (Number(t.importe) || 0), 0) +
      gastos.reduce((acc, g) => acc + (Number(g.importe) || 0), 0)
  );

export const sumAdelantos = (adelantos: Array<Pick<ConsorcioAdelanto, 'importe'>> = []) =>
  roundMoney(adelantos.reduce((acc, a) => acc + (Number(a.importe) || 0), 0));

export const calcGanancia = (presupuesto?: number | null, costos?: number | null) =>
  roundMoney((Number(presupuesto) || 0) - (Number(costos) || 0));

export const calcSaldoPorCobrar = (presupuesto?: number | null, adelantos?: number | null) =>
  roundMoney((Number(presupuesto) || 0) - (Number(adelantos) || 0));

export const moneyEquals = (a?: number | null, b?: number | null) =>
  roundMoney(Number(a) || 0) === roundMoney(Number(b) || 0);

export const GASTO_TIPO_LABELS: Record<ConsorcioDesgloseGasto['tipo'], string> = {
  material: 'Material',
  repuesto: 'Repuesto',
  insumo: 'Insumo',
  traslado: 'Traslado',
  otro: 'Otro',
};

export const CONSORCIO_ESTADO_LABELS: Record<TareaConsorcio['estado'], string> = {
  presupuesto: 'Presupuesto',
  confirmado: 'Confirmado',
  pendiente: 'Pendiente',
  en_progreso: 'En progreso',
  completada: 'Completada',
  cancelada: 'Cancelada',
  PENDIENTE_PAGO: 'Pendiente de pago',
  FACTURADO: 'Facturado',
  PAGADO: 'Pagado',
};

export const ESTADOS_COBRO = new Set(['PENDIENTE_PAGO', 'FACTURADO', 'PAGADO']);

export const canEditDesglose = (estado?: string) => !ESTADOS_COBRO.has(String(estado || ''));

export const detallePathForRole = (rol: string | undefined, taskId: string) => {
  if (rol === 'adminConsorcio') return `/adminConsorcio/tareas/${taskId}`;
  return `/admin/tareas-consorcio/${taskId}`;
};
