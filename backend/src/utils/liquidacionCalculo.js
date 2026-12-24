/**
 * Fórmulas de liquidación en un único lugar.
 * Las usan los virtuals de TareaLiquidacion y las consultas livianas (.lean()), para que
 * ambos caminos devuelvan siempre los mismos importes.
 */

const CAMPOS_CALCULADOS = [
  'totalPresupuesto',
  'difExcedente',
  'gananciaMaterial',
  'gananciaTotal',
  'repartida',
  'pagoTecnico',
  'futurgas',
  'pago15Dias',
  'gananciaFuturgas',
];

const CAMPOS_IMPORTE = [
  'manoObra',
  'materiales',
  'cobertura',
  'excedente',
  'materialReal',
  'boletasMateriales',
];

/** Porcentaje del primer técnico (0 a 1). Sin dato: 70%. */
function porcentajeTecnicoDe(liquidacion) {
  const raw = liquidacion?.tarea?.tecnicos?.[0]?.porcentajeTecnico;
  let porcentaje = raw == null || Number.isNaN(Number(raw)) ? 0.7 : Number(raw);
  // Compat: si alguien guardó 70 en vez de 0.7
  if (porcentaje > 1) porcentaje = porcentaje / 100;
  return Math.min(1, Math.max(0, porcentaje));
}

function calcularLiquidacion(liquidacion) {
  const manoObra = liquidacion.manoObra ?? 0;
  const materiales = liquidacion.materiales ?? 0;
  const cobertura = liquidacion.cobertura ?? 0;
  const excedente = liquidacion.excedente ?? 0;
  const materialReal = liquidacion.materialReal ?? 0;
  const boletasMateriales = liquidacion.boletasMateriales ?? 0;
  const porcentaje = porcentajeTecnicoDe(liquidacion);

  const totalPresupuesto = manoObra + materiales;
  const difExcedente = excedente - materiales;
  const gananciaMaterial = materiales - materialReal;
  const gananciaTotal = totalPresupuesto - materialReal;
  const repartida = gananciaTotal - gananciaMaterial;
  const pagoTecnico = repartida * porcentaje;
  const futurgas = repartida * (1 - porcentaje) + gananciaMaterial;
  const pago15Dias =
    cobertura + excedente - materialReal - difExcedente - futurgas - gananciaMaterial;
  const gananciaFuturgas = futurgas - boletasMateriales;

  return {
    totalPresupuesto,
    difExcedente,
    gananciaMaterial,
    gananciaTotal,
    repartida,
    pagoTecnico,
    futurgas,
    pago15Dias,
    gananciaFuturgas,
  };
}

/** Completa una liquidación .lean() con los defaults del schema y los importes calculados. */
function completarLiquidacion(liquidacion) {
  const out = { ...liquidacion };
  for (const campo of CAMPOS_IMPORTE) {
    if (out[campo] === undefined) out[campo] = 0;
  }
  if (out.observacionesFinancieras === undefined) out.observacionesFinancieras = '';
  return Object.assign(out, calcularLiquidacion(out));
}

module.exports = {
  CAMPOS_CALCULADOS,
  calcularLiquidacion,
  completarLiquidacion,
};
