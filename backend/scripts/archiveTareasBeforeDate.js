/**
 * Archivado lógico (soft-archive) de tareas normales creadas antes de una fecha de corte
 * y de todos los documentos dependientes (TareaLiquidacion, Observacion, Reclamo, PagoManual).
 *
 * Uso:
 *   node scripts/archiveTareasBeforeDate.js                          # dry-run (default, corte 2026-12-01 AR)
 *   node scripts/archiveTareasBeforeDate.js --apply                  # aplica borrado lógico
 *   node scripts/archiveTareasBeforeDate.js --before=2026-12-01 --apply
 *   node scripts/archiveTareasBeforeDate.js --revert --motivo=corte_2026-12-01
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const mongoose = require('mongoose');

const Tarea = require('../src/models/Tarea');
const TareaLiquidacion = require('../src/models/TareaLiquidacion');
const Observacion = require('../src/models/Observacion');
const Reclamo = require('../src/models/Reclamo');
const PagoManual = require('../src/models/PagoManual');

const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(`--${name}`);
const getArg = (name, fallback) => {
  const prefix = `--${name}=`;
  const found = args.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
};

const APPLY = hasFlag('apply');
const REVERT = hasFlag('revert');
const BEFORE_DATE = getArg('before', '2026-12-01');
const MOTIVO = getArg('motivo', `corte_${BEFORE_DATE}`);
const CHUNK_SIZE = 1000;

function parseCutoffAr(dateStr) {
  // 00:00:00 hora Argentina (UTC-3) del día de corte
  const iso = dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00-03:00`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Fecha inválida en --before=${dateStr}`);
  }
  return d;
}

function chunkArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function runRevert() {
  const filter = { archivada: true, archivadaMotivo: MOTIVO };
  const update = { $set: { archivada: false, archivadaAt: null, archivadaMotivo: '' } };

  const models = [
    ['Tarea', Tarea],
    ['TareaLiquidacion', TareaLiquidacion],
    ['Observacion', Observacion],
    ['Reclamo', Reclamo],
    ['PagoManual', PagoManual],
  ];

  console.log(`\n[REVERT] Buscando documentos con archivadaMotivo="${MOTIVO}"...`);
  for (const [label, Model] of models) {
    const count = await Model.countDocuments(filter, { includeArchived: true });
    if (APPLY) {
      const res = await Model.collection.updateMany(filter, update);
      console.log(`  - ${label}: revertidos ${res.modifiedCount} (encontrados ${count})`);
    } else {
      console.log(`  - ${label}: se revertirían ${count} (pasá --apply para ejecutar)`);
    }
  }
}

async function runArchive() {
  const cutoff = parseCutoffAr(BEFORE_DATE);
  console.log(`\n[${APPLY ? 'APPLY' : 'DRY-RUN'}] Corte: < ${cutoff.toISOString()} (${BEFORE_DATE} 00:00 AR) | motivo="${MOTIVO}"`);

  const tareaFilter = {
    archivada: { $ne: true },
    $or: [
      { fechaCreacion: { $lt: cutoff } },
      { fechaCreacion: { $exists: false }, createdAt: { $lt: cutoff } },
      { fechaCreacion: null, createdAt: { $lt: cutoff } },
    ],
  };

  const tareasToArchive = await Tarea.find(tareaFilter, { _id: 1 })
    .setOptions({ includeArchived: true })
    .lean();
  const tareaIds = tareasToArchive.map((t) => t._id);
  const tareaIdSet = new Set(tareaIds.map((id) => String(id)));

  const tareasActivasRestantes = await Tarea.countDocuments({
    archivada: { $ne: true },
    _id: { $nin: tareaIds },
  });

  console.log(`\nTareas normales a archivar: ${tareaIds.length}`);
  console.log(`Tareas normales que permanecen activas (>= ${BEFORE_DATE}): ${tareasActivasRestantes}`);

  if (tareaIds.length === 0) {
    console.log('No hay tareas para archivar con ese corte.');
    return;
  }

  let liqCount = 0;
  let obsCount = 0;
  let recCount = 0;
  for (const chunk of chunkArray(tareaIds, CHUNK_SIZE)) {
    liqCount += await TareaLiquidacion.countDocuments(
      { archivada: { $ne: true }, tarea: { $in: chunk } },
      { includeArchived: true }
    );
    obsCount += await Observacion.countDocuments(
      { archivada: { $ne: true }, tarea: { $in: chunk } },
      { includeArchived: true }
    );
    recCount += await Reclamo.countDocuments(
      { archivada: { $ne: true }, tarea: { $in: chunk } },
      { includeArchived: true }
    );
  }

  // Pagos manuales vinculados exclusivamente a tareas archivadas
  const pagosConTareas = await PagoManual.find(
    { archivada: { $ne: true }, 'tareas.0': { $exists: true } },
    { _id: 1, tareas: 1 }
  )
    .setOptions({ includeArchived: true })
    .lean();

  const pagosToArchiveIds = [];
  let pagosMixtos = 0;
  for (const p of pagosConTareas) {
    const ids = (p.tareas || []).map((id) => String(id));
    if (ids.length === 0) continue;
    const archivedHits = ids.filter((id) => tareaIdSet.has(id)).length;
    if (archivedHits === ids.length) {
      pagosToArchiveIds.push(p._id);
    } else if (archivedHits > 0) {
      pagosMixtos += 1;
    }
  }

  console.log(`Dependencias a archivar:`);
  console.log(`  - TareaLiquidacion: ${liqCount}`);
  console.log(`  - Observacion:      ${obsCount}`);
  console.log(`  - Reclamo:          ${recCount}`);
  console.log(`  - PagoManual:       ${pagosToArchiveIds.length} (mixtos conservados: ${pagosMixtos})`);

  if (!APPLY) {
    console.log('\nModo DRY-RUN: no se modificó nada. Ejecutá con --apply para aplicar.');
    return;
  }

  const now = new Date();
  const archiveUpdate = {
    $set: {
      archivada: true,
      archivadaAt: now,
      archivadaMotivo: MOTIVO,
    },
  };

  let modTareas = 0;
  let modLiq = 0;
  let modObs = 0;
  let modRec = 0;
  let modPagos = 0;

  for (const chunk of chunkArray(tareaIds, CHUNK_SIZE)) {
    const rT = await Tarea.collection.updateMany(
      { _id: { $in: chunk }, archivada: { $ne: true } },
      archiveUpdate
    );
    modTareas += rT.modifiedCount;

    const rL = await TareaLiquidacion.collection.updateMany(
      { tarea: { $in: chunk }, archivada: { $ne: true } },
      archiveUpdate
    );
    modLiq += rL.modifiedCount;

    const rO = await Observacion.collection.updateMany(
      { tarea: { $in: chunk }, archivada: { $ne: true } },
      archiveUpdate
    );
    modObs += rO.modifiedCount;

    const rR = await Reclamo.collection.updateMany(
      { tarea: { $in: chunk }, archivada: { $ne: true } },
      archiveUpdate
    );
    modRec += rR.modifiedCount;
  }

  for (const chunk of chunkArray(pagosToArchiveIds, CHUNK_SIZE)) {
    const rP = await PagoManual.collection.updateMany(
      { _id: { $in: chunk }, archivada: { $ne: true } },
      archiveUpdate
    );
    modPagos += rP.modifiedCount;
  }

  console.log('\nArchivado aplicado correctamente:');
  console.log(`  - Tarea:            ${modTareas}`);
  console.log(`  - TareaLiquidacion: ${modLiq}`);
  console.log(`  - Observacion:      ${modObs}`);
  console.log(`  - Reclamo:          ${modRec}`);
  console.log(`  - PagoManual:       ${modPagos}`);
  console.log(`\nPara revertir: node scripts/archiveTareasBeforeDate.js --revert --motivo=${MOTIVO} --apply`);
}

async function main() {
  if (!process.env.MONGODB_URI) {
    throw new Error('Falta MONGODB_URI en el entorno o en backend/.env');
  }
  await mongoose.connect(process.env.MONGODB_URI);
  try {
    if (REVERT) {
      await runRevert();
    } else {
      await runArchive();
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
