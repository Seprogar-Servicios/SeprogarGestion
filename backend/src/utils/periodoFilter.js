/**
 * Filtro de tareas por período para Análisis.
 * Devuelve a propósito un conjunto apenas más amplio que el pedido (un día de margen por
 * huso horario, más las tareas sin fecha de ejecución válida). El recorte exacto lo sigue
 * haciendo el frontend, así los totales no cambian.
 */
const YMD = /^\d{4}-\d{2}-\d{2}$/;

function moverDias(ymd, dias) {
  const d = new Date(`${ymd}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** @returns condición para Mongo, o null si el período no es válido (sin recorte). */
function buildPeriodoTareaFilter(desde, hasta) {
  if (typeof desde !== 'string' || typeof hasta !== 'string') return null;
  if (!YMD.test(desde) || !YMD.test(hasta)) return null;

  const inicio = moverDias(desde, -1);
  const fin = moverDias(hasta, 2);
  if (!inicio || !fin) return null;

  return {
    $or: [
      { fechaEjecucion: { $gte: inicio, $lt: fin } },
      { fechaEjecucion: { $not: /^\d{4}-\d{2}-\d{2}($|T)/ } },
    ],
  };
}

module.exports = { buildPeriodoTareaFilter };
