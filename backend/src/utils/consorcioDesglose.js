/** Helpers de costos / presupuesto / cobranzas de tareas de consorcio. */

const ESTADOS_COBRO = new Set(['PENDIENTE_PAGO', 'FACTURADO', 'PAGADO']);

const roundMoney = (n) => Math.round((Number(n) || 0) * 100) / 100;

const normalizeObjectIdList = (raw) => {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (item == null) return null;
      if (typeof item === 'string') return item.trim() || null;
      if (typeof item === 'object' && item._id) return String(item._id);
      return String(item);
    })
    .filter(Boolean);
};

const normalizeTrabajo = (raw, index = 0) => {
  const descripcion = String(raw?.descripcion || '').trim();
  const importe = roundMoney(raw?.importe);
  if (!descripcion) {
    throw new Error(`Mano de obra #${index + 1}: la descripción es obligatoria`);
  }
  if (!Number.isFinite(importe) || importe < 0) {
    throw new Error(`Mano de obra #${index + 1}: el importe debe ser un número ≥ 0`);
  }
  const terciarizado = Boolean(raw?.terciarizado);
  const empresaTerciarizada = String(raw?.empresaTerciarizada || '').trim();
  if (terciarizado && !empresaTerciarizada) {
    throw new Error(`Mano de obra #${index + 1}: indicá la empresa terciarizada`);
  }
  const cantidadRaw = raw?.cantidad;
  const cantidad =
    cantidadRaw === '' || cantidadRaw == null || cantidadRaw === undefined
      ? undefined
      : Number(cantidadRaw);
  if (cantidad !== undefined && (!Number.isFinite(cantidad) || cantidad < 0)) {
    throw new Error(`Mano de obra #${index + 1}: la cantidad debe ser un número ≥ 0`);
  }
  return {
    descripcion,
    tecnicos: terciarizado ? [] : normalizeObjectIdList(raw?.tecnicos),
    terciarizado,
    empresaTerciarizada: terciarizado ? empresaTerciarizada : '',
    ubicacion: String(raw?.ubicacion || '').trim(),
    ...(cantidad !== undefined ? { cantidad } : {}),
    importe,
    observaciones: String(raw?.observaciones || '').trim(),
    orden: Number.isFinite(Number(raw?.orden)) ? Number(raw.orden) : index,
  };
};

const GASTO_TIPOS = new Set(['material', 'repuesto', 'insumo', 'traslado', 'otro']);

const normalizeGasto = (raw, index = 0) => {
  const descripcion = String(raw?.descripcion || '').trim();
  const importe = roundMoney(raw?.importe);
  if (!descripcion) {
    throw new Error(`Gasto #${index + 1}: la descripción es obligatoria`);
  }
  if (!Number.isFinite(importe) || importe < 0) {
    throw new Error(`Gasto #${index + 1}: el importe debe ser un número ≥ 0`);
  }
  const tipoRaw = String(raw?.tipo || 'otro').trim();
  const tipo = GASTO_TIPOS.has(tipoRaw) ? tipoRaw : 'otro';
  const cantidadRaw = raw?.cantidad;
  const cantidad =
    cantidadRaw === '' || cantidadRaw == null || cantidadRaw === undefined
      ? undefined
      : Number(cantidadRaw);
  if (cantidad !== undefined && (!Number.isFinite(cantidad) || cantidad < 0)) {
    throw new Error(`Gasto #${index + 1}: la cantidad debe ser un número ≥ 0`);
  }
  return {
    tipo,
    descripcion,
    ...(cantidad !== undefined ? { cantidad } : {}),
    importe,
    observaciones: String(raw?.observaciones || '').trim(),
    orden: Number.isFinite(Number(raw?.orden)) ? Number(raw.orden) : index,
  };
};

const normalizeAdelanto = (raw, index = 0) => {
  const concepto = String(raw?.concepto || raw?.descripcion || '').trim();
  const importe = roundMoney(raw?.importe);
  if (!concepto) {
    throw new Error(`Adelanto #${index + 1}: el concepto es obligatorio`);
  }
  if (!Number.isFinite(importe) || importe < 0) {
    throw new Error(`Adelanto #${index + 1}: el importe debe ser un número ≥ 0`);
  }
  return {
    concepto,
    importe,
    fecha: String(raw?.fecha || '').trim(),
    observaciones: String(raw?.observaciones || '').trim(),
    orden: Number.isFinite(Number(raw?.orden)) ? Number(raw.orden) : index,
  };
};

const parseDesgloseBody = (body = {}) => {
  const trabajosRaw = Array.isArray(body.trabajos)
    ? body.trabajos
    : Array.isArray(body.desgloseTrabajos)
      ? body.desgloseTrabajos
      : [];
  const gastosRaw = Array.isArray(body.gastos)
    ? body.gastos
    : Array.isArray(body.desgloseGastos)
      ? body.desgloseGastos
      : [];
  const trabajos = trabajosRaw.map((t, i) => normalizeTrabajo(t, i));
  const gastos = gastosRaw.map((g, i) => normalizeGasto(g, i));
  return { trabajos, gastos };
};

const parseAdelantosBody = (body = {}) => {
  const raw = Array.isArray(body.adelantos) ? body.adelantos : [];
  return raw.map((a, i) => normalizeAdelanto(a, i));
};

const sumDesglose = (trabajos = [], gastos = []) =>
  roundMoney(
    trabajos.reduce((acc, t) => acc + (Number(t.importe) || 0), 0) +
      gastos.reduce((acc, g) => acc + (Number(g.importe) || 0), 0)
  );

const sumAdelantos = (adelantos = []) =>
  roundMoney(adelantos.reduce((acc, a) => acc + (Number(a.importe) || 0), 0));

const moneyEquals = (a, b) => roundMoney(a) === roundMoney(b);

const isEstadoCobro = (estado) => ESTADOS_COBRO.has(String(estado || ''));

const INTERNAL_FIELDS = [
  'desgloseTrabajos',
  'desgloseGastos',
  'adelantos',
  'presupuestoOrigen',
  'presupuestoAceptadoAt',
  'presupuestoVersion',
  'observacionesInternas',
];

/**
 * Sanitiza la tarea según el rol:
 * - tecnico: sin presupuesto ni costos/cobranzas
 * - adminConsorcio: ve presupuesto, NO ve desglose/ganancia/adelantos
 * - admin/super: todo
 */
function sanitizeTareaConsorcioForViewer(data, user) {
  if (!user) return data;
  const rol = user.rol;

  const stripOne = (task) => {
    if (!task) return task;
    const obj =
      typeof task.toObject === 'function' ? task.toObject({ virtuals: true }) : { ...task };

    if (rol === 'usuario') {
      delete obj.precio;
      for (const f of INTERNAL_FIELDS) delete obj[f];
      return obj;
    }

    if (rol === 'adminConsorcio') {
      for (const f of INTERNAL_FIELDS) delete obj[f];
      return obj;
    }

    return obj;
  };

  if (Array.isArray(data)) return data.map(stripOne);
  return stripOne(data);
}

/** @deprecated alias */
const stripPresupuestoForTecnico = (data, user) => sanitizeTareaConsorcioForViewer(data, user);

const techIdsFromTrabajo = (trabajo) =>
  normalizeObjectIdList(trabajo?.tecnicos || []);

/** Une todos los técnicos de mano de obra (para sincronizar tarea.tecnicos). */
const collectTecnicosFromTrabajos = (trabajos = []) => {
  const ids = [];
  for (const t of trabajos) {
    if (t?.terciarizado) continue;
    for (const id of techIdsFromTrabajo(t)) ids.push(id);
  }
  return [...new Set(ids)];
};

/**
 * Alinea mano de obra con los técnicos de la tarea:
 * - Crea filas importe 0 (1 técnico c/u) para los que faltan.
 * - Quita filas auto (importe 0 + 1 técnico) de técnicos removidos.
 * - Conserva filas con costo; esos técnicos vuelven al set de la tarea.
 * namesById: mapa opcional id → nombre para la descripción.
 */
const syncManoObraWithTaskTecnicos = (trabajos = [], tecnicoIds = [], namesById = {}) => {
  const wanted = new Set((tecnicoIds || []).map(String).filter(Boolean));
  const existing = Array.isArray(trabajos) ? [...trabajos] : [];

  const kept = existing.filter((t) => {
    if (t?.terciarizado) return true;
    const ids = techIdsFromTrabajo(t);
    const importe = roundMoney(t.importe);
    // Filas auto sin costo de un técnico ya no asignado → se eliminan
    if (importe === 0 && ids.length === 1 && !wanted.has(ids[0])) return false;
    return true;
  });

  const covered = new Set();
  for (const t of kept) {
    if (t?.terciarizado) continue;
    for (const id of techIdsFromTrabajo(t)) covered.add(id);
  }

  for (const id of wanted) {
    if (covered.has(id)) continue;
    const nombre = namesById[id];
    kept.push({
      descripcion: nombre ? `Mano de obra · ${nombre}` : 'Mano de obra',
      tecnicos: [id],
      importe: 0,
      observaciones: '',
      orden: kept.length,
    });
    covered.add(id);
  }

  // Técnicos finales = los pedidos + los que quedan en filas con costo
  const finalTecnicos = new Set(wanted);
  for (const t of kept) {
    for (const id of techIdsFromTrabajo(t)) finalTecnicos.add(id);
  }

  return {
    trabajos: kept.map((t, orden) => ({ ...t, orden })),
    tecnicos: [...finalTecnicos],
  };
};

module.exports = {
  ESTADOS_COBRO,
  roundMoney,
  parseDesgloseBody,
  parseAdelantosBody,
  sumDesglose,
  sumAdelantos,
  moneyEquals,
  isEstadoCobro,
  sanitizeTareaConsorcioForViewer,
  stripPresupuestoForTecnico,
  collectTecnicosFromTrabajos,
  syncManoObraWithTaskTecnicos,
};
