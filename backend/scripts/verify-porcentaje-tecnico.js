/**
 * Verifica conversión UI 0–100 ↔ DB 0–1 y fórmulas de liquidación.
 * node scripts/verify-porcentaje-tecnico.js
 */

const FAIL = [];
const PASS = [];
function assert(cond, msg) {
  if (cond) PASS.push(msg);
  else FAIL.push(msg);
}

function fractionToPercentInput(value) {
  if (value == null || Number.isNaN(Number(value))) return '';
  const n = Number(value);
  if (n > 1) return Math.min(100, Math.max(0, Math.round(n)));
  return Math.min(100, Math.max(0, Math.round(n * 100)));
}

function percentInputToFraction(value) {
  if (value === '' || value == null) return 0;
  const n = Number(value);
  if (Number.isNaN(n)) return 0;
  return Math.min(1, Math.max(0, n / 100));
}

function parsePercentInput(raw) {
  if (String(raw).trim() === '') return '';
  const n = Number(raw);
  if (Number.isNaN(n)) return '';
  return Math.min(100, Math.max(0, n));
}

function normalizePorcentajeTecnicoBody(body) {
  const out = { ...body };
  if (!Object.prototype.hasOwnProperty.call(out, 'porcentajeTecnico')) return out;
  const raw = out.porcentajeTecnico;
  if (raw === '' || raw == null) {
    delete out.porcentajeTecnico;
    return out;
  }
  let n = Number(raw);
  if (Number.isNaN(n)) {
    delete out.porcentajeTecnico;
    return out;
  }
  if (n > 1) n = n / 100;
  out.porcentajeTecnico = Math.min(1, Math.max(0, Math.round(n * 10000) / 10000));
  return out;
}

function porcentajeTecnicoDeLiquidacion(doc) {
  const raw = doc?.tarea?.tecnicos?.[0]?.porcentajeTecnico;
  let porcentaje = raw == null || Number.isNaN(Number(raw)) ? 0.7 : Number(raw);
  if (porcentaje > 1) porcentaje = porcentaje / 100;
  return Math.min(1, Math.max(0, porcentaje));
}

function calc(doc) {
  const totalPresupuesto = doc.manoObra + doc.materiales;
  const gananciaMaterial = doc.materiales - doc.materialReal;
  const gananciaTotal = totalPresupuesto - doc.materialReal;
  const repartida = gananciaTotal - gananciaMaterial;
  const porcentaje = porcentajeTecnicoDeLiquidacion(doc);
  const pagoTecnico = repartida * porcentaje;
  const futurgas = repartida * (1 - porcentaje) + gananciaMaterial;
  return { repartida, porcentaje, pagoTecnico, futurgas };
}

// UI: poder borrar el 0
assert(parsePercentInput('') === '', 'UI: input vacío permitido');
assert(parsePercentInput('0') === 0, 'UI: 0 válido');
assert(parsePercentInput('70') === 70, 'UI: 70 válido');
assert(parsePercentInput('150') === 100, 'UI: tope 100');
assert(parsePercentInput('-5') === 0, 'UI: piso 0');

// Conversión round-trip
assert(percentInputToFraction(70) === 0.7, '70% → 0.7');
assert(percentInputToFraction(100) === 1, '100% → 1');
assert(percentInputToFraction(0) === 0, '0% → 0');
assert(percentInputToFraction('') === 0, 'vacío al guardar → 0');
assert(fractionToPercentInput(0.7) === 70, '0.7 → 70');
assert(fractionToPercentInput(0) === 0, '0 → 0 (no falsy)');
assert(fractionToPercentInput(1) === 100, '1 → 100');

// BE normalize acepta 70 o 0.7
assert(normalizePorcentajeTecnicoBody({ porcentajeTecnico: 70 }).porcentajeTecnico === 0.7, 'BE: 70 → 0.7');
assert(normalizePorcentajeTecnicoBody({ porcentajeTecnico: 0.65 }).porcentajeTecnico === 0.65, 'BE: 0.65 se conserva');
assert(
  !Object.prototype.hasOwnProperty.call(
    normalizePorcentajeTecnicoBody({ porcentajeTecnico: '' }),
    'porcentajeTecnico'
  ),
  'BE: vacío se omite'
);

// Cálculos con 70%
const base = {
  manoObra: 1000,
  materiales: 500,
  materialReal: 200,
  tarea: { tecnicos: [{ porcentajeTecnico: 0.7 }] },
};
const c70 = calc(base);
assert(c70.repartida === 1000, 'repartida = 1000');
assert(Math.abs(c70.pagoTecnico - 700) < 1e-9, 'pagoTecnico 70% = 700');
assert(Math.abs(c70.futurgas - 600) < 1e-9, 'futurgas 30%*1000 + 300 = 600');

// 0% no debe caer al default 0.7
const c0 = calc({ ...base, tarea: { tecnicos: [{ porcentajeTecnico: 0 }] } });
assert(c0.porcentaje === 0, '0% no usa default 0.7');
assert(c0.pagoTecnico === 0, 'pagoTecnico con 0% = 0');
assert(Math.abs(c0.futurgas - 1300) < 1e-9, 'futurgas con 0% = repartida + gananciaMaterial');

// 100%
const c100 = calc({ ...base, tarea: { tecnicos: [{ porcentajeTecnico: 1 }] } });
assert(c100.pagoTecnico === 1000, 'pagoTecnico 100% = repartida');
assert(c100.futurgas === 300, 'futurgas 100% = solo gananciaMaterial');

// Compat valor guardado como 80
const c80legacy = calc({ ...base, tarea: { tecnicos: [{ porcentajeTecnico: 80 }] } });
assert(Math.abs(c80legacy.porcentaje - 0.8) < 1e-9, 'legacy 80 se interpreta como 80%');
assert(Math.abs(c80legacy.pagoTecnico - 800) < 1e-9, 'pagoTecnico legacy 80% = 800');

console.log('=== verify-porcentaje-tecnico ===');
PASS.forEach((m) => console.log('PASS:', m));
if (FAIL.length) {
  FAIL.forEach((m) => console.log('FAIL:', m));
  console.log(`\nRESULT: ${FAIL.length} fallos / ${PASS.length} ok`);
  process.exit(1);
}
console.log(`\nRESULT: OK (${PASS.length} aserciones)`);
