/**
 * Verificación local del bug:
 * - al crear, administradorConsorcio venía como ObjectId crudo
 * - al editar, el FE mandaba "" y Mongo hacía CastError
 *
 * Ejecutar: node scripts/verify-consorcio-admin-edit.js
 */
const mongoose = require('mongoose');

const FAIL = [];
const PASS = [];

function assert(cond, msg) {
  if (cond) PASS.push(msg);
  else FAIL.push(msg);
}

// --- Helpers espejo del frontend ---
function adminConsorcioIdOf(admin) {
  if (!admin) return '';
  if (typeof admin === 'string') return admin;
  if (typeof admin === 'object' && admin._id) return String(admin._id);
  return '';
}

function adminConsorcioNombreOf(admin, usersById) {
  if (!admin) return '';
  if (typeof admin === 'object' && admin.nombre) return String(admin.nombre);
  const id = adminConsorcioIdOf(admin);
  if (id && usersById?.has(id)) return usersById.get(id) || '';
  return '';
}

function buildUpdatePayload(formData, editingTask) {
  const updateData = {
    titulo: formData.titulo,
    descripcion: formData.descripcion,
    precio: parseFloat(formData.precio) || 0,
    cliente: formData.cliente,
    direccion: formData.direccion,
    fechaEjecucion: formData.fechaEjecucion,
    franja_horaria: formData.franja_horaria || '',
    tecnicos: formData.tecnicos,
  };
  const adminId =
    formData.administradorConsorcio || adminConsorcioIdOf(editingTask.administradorConsorcio);
  if (adminId) updateData.administradorConsorcio = adminId;
  return updateData;
}

function sanitizeBackendUpdate(updateData) {
  const data = { ...updateData };
  if (
    data.administradorConsorcio === '' ||
    data.administradorConsorcio == null ||
    !mongoose.Types.ObjectId.isValid(String(data.administradorConsorcio))
  ) {
    delete data.administradorConsorcio;
  }
  return data;
}

async function main() {
  const adminId = new mongoose.Types.ObjectId().toString();
  const usersById = new Map([[adminId, 'Admin Demo']]);

  // 1) ID crudo (respuesta create vieja / sin populate)
  const rawAdmin = adminId;
  assert(adminConsorcioIdOf(rawAdmin) === adminId, 'FE: id desde string crudo');
  assert(
    adminConsorcioNombreOf(rawAdmin, usersById) === 'Admin Demo',
    'FE: nombre resuelto desde users cuando viene ID crudo'
  );
  assert(
    adminConsorcioNombreOf(rawAdmin) === '',
    'FE: sin users, ID crudo no inventa nombre (antes mostraba No asignado)'
  );

  // 2) objeto populado
  const populated = { _id: adminId, nombre: 'Admin Demo' };
  assert(adminConsorcioIdOf(populated) === adminId, 'FE: id desde objeto populado');
  assert(adminConsorcioNombreOf(populated) === 'Admin Demo', 'FE: nombre desde objeto populado');

  // 3) Bug original: ?._id sobre string → ''
  const buggyId = rawAdmin?._id || '';
  assert(buggyId === '', 'Reproduce bug: string?._id da vacío');
  assert(adminConsorcioIdOf(rawAdmin) !== '', 'Fix: helper obtiene id del string');

  // 4) Payload de update cuando formData.admin quedó vacío pero editingTask tiene ID crudo
  const updateFromBugState = buildUpdatePayload(
    {
      titulo: 'Loreto 2219',
      descripcion: 'Electricidad',
      precio: '240000',
      cliente: 'Darío',
      direccion: 'Virrey Loreto 2219',
      fechaEjecucion: '2026-10-27',
      franja_horaria: '',
      administradorConsorcio: '', // como antes
      tecnicos: [],
    },
    { administradorConsorcio: adminId }
  );
  assert(
    updateFromBugState.administradorConsorcio === adminId,
    'FE update: recupera admin desde editingTask si form quedó vacío'
  );
  assert(
    updateFromBugState.administradorConsorcio !== '',
    'FE update: nunca manda string vacío'
  );

  // 5) Payload cuando no hay admin en ningún lado → omitir campo
  const updateSinAdmin = buildUpdatePayload(
    {
      titulo: 'X',
      descripcion: 'Y',
      precio: '1',
      cliente: '',
      direccion: '',
      fechaEjecucion: '',
      franja_horaria: '',
      administradorConsorcio: '',
      tecnicos: [],
    },
    { administradorConsorcio: null }
  );
  assert(
    !Object.prototype.hasOwnProperty.call(updateSinAdmin, 'administradorConsorcio'),
    'FE update: omite administradorConsorcio si no hay id'
  );

  // 6) Sanitize backend: "" no debe llegar a findByIdAndUpdate
  const sanitizedEmpty = sanitizeBackendUpdate({ titulo: 't', administradorConsorcio: '' });
  assert(
    !Object.prototype.hasOwnProperty.call(sanitizedEmpty, 'administradorConsorcio'),
    'BE: borra administradorConsorcio vacío'
  );

  const sanitizedValid = sanitizeBackendUpdate({
    titulo: 't',
    administradorConsorcio: adminId,
  });
  assert(
    sanitizedValid.administradorConsorcio === adminId,
    'BE: conserva ObjectId válido'
  );

  // 7) Cast real de mongoose: "" falla; omitir no pisa el valor
  const schema = new mongoose.Schema({
    titulo: String,
    administradorConsorcio: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Usuario',
      required: true,
    },
  });
  // Nombre único por corrida para no chocar con hot-reload
  const Model = mongoose.models._VerifyConsorcioAdmin || mongoose.model('_VerifyConsorcioAdmin', schema);

  const doc = new Model({
    titulo: 'Tarea',
    administradorConsorcio: adminId,
  });
  const syncOk = doc.validateSync();
  assert(!syncOk, 'Mongoose: documento con ObjectId válido pasa validateSync');

  let castFailed = false;
  try {
    doc.set('administradorConsorcio', '');
    const err = doc.validateSync();
    castFailed = Boolean(err && err.errors && err.errors.administradorConsorcio);
  } catch {
    castFailed = true;
  }
  assert(castFailed, 'Mongoose: set("") en administradorConsorcio falla (Cast/required)');

  // Simular update merge: si sanitize borra "", el doc conserva el id original
  const existing = { administradorConsorcio: adminId, titulo: 'Tarea' };
  const bodyBug = { titulo: 'Tarea editada', administradorConsorcio: '' };
  const merged = { ...existing, ...sanitizeBackendUpdate(bodyBug), fechaModificacion: new Date() };
  assert(
    merged.administradorConsorcio === adminId,
    'Flujo completo: sanitize + merge conserva admin existente'
  );
  assert(merged.titulo === 'Tarea editada', 'Flujo completo: título sí se actualiza');

  // 9) Reasignación explícita con ObjectId válido
  const otroAdmin = new mongoose.Types.ObjectId().toString();
  const reassigned = sanitizeBackendUpdate({
    titulo: 'Tarea',
    administradorConsorcio: otroAdmin,
  });
  assert(
    reassigned.administradorConsorcio === otroAdmin,
    'BE: permite reasignar encargado con ObjectId válido'
  );

  // 8) ObjectId.isValid('')
  assert(
    mongoose.Types.ObjectId.isValid('') === false,
    'Mongoose: ObjectId.isValid("") === false'
  );

  console.log('=== verify-consorcio-admin-edit ===');
  PASS.forEach((m) => console.log('PASS:', m));
  if (FAIL.length) {
    FAIL.forEach((m) => console.log('FAIL:', m));
    console.log(`\nRESULT: ${FAIL.length} fallos / ${PASS.length} ok`);
    process.exit(1);
  }
  console.log(`\nRESULT: OK (${PASS.length} aserciones)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
