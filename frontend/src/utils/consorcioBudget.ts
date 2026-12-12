import type {
  ConsorcioAdelanto,
  ConsorcioDesgloseGasto,
  ConsorcioDesgloseTrabajo,
  TareaConsorcio,
} from '../types';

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
