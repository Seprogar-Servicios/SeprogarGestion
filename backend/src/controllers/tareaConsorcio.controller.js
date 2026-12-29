const TareaConsorcio = require('../models/TareaConsorcio');
const Usuario = require('../models/User');
const mongoose = require('mongoose');
const { sendNotification } = require('../utils/push');
const { isPrivilegedAdmin } = require('../utils/roles');
const {
  parseDesgloseBody,
  parseAdelantosBody,
  sumDesglose,
  sumAdelantos,
  moneyEquals,
  sanitizeTareaConsorcioForViewer,
  roundMoney,
  collectTecnicosFromTrabajos,
  syncManoObraWithTaskTecnicos,
} = require('../utils/consorcioDesglose');
const {
  optimizeUploadedImage,
  getOrCreateThumbnail,
  deleteThumbnailsFor,
  sendCachedFile,
  createShortTtlCache,
} = require('../utils/imageOptimizer');

const consorcioPhotoAccessCache = createShortTtlCache(30_000, 300);

const ADMIN_UPDATE_FIELDS = new Set([
  'titulo',
  'descripcion',
  'precio',
  'cliente',
  'numeroTitular',
  'direccion',
  'fechaEjecucion',
  'franja_horaria',
  'estado',
  'tecnicos',
  'administradorConsorcio',
  'origen',
  'observacionesInternas',
]);

const ADMIN_CONSORCIO_UPDATE_FIELDS = new Set(['estado']);
const TECNICO_UPDATE_FIELDS = new Set(['estado']);

function pickAllowedFields(body, allowed) {
  const out = {};
  for (const key of Object.keys(body || {})) {
    if (allowed.has(key)) out[key] = body[key];
  }
  return out;
}

async function populateTareaConsorcio(idOrDoc, { lean = false } = {}) {
  const id = idOrDoc && idOrDoc._id ? idOrDoc._id : idOrDoc;
  const q = TareaConsorcio.findById(id)
    .populate('administradorConsorcio', 'nombre email')
    .populate('tecnicos', 'nombre email')
    .populate('creadoPor', 'nombre email')
    .populate('desgloseTrabajos.tecnicos', 'nombre email')
    .populate('historialEstados.usuario', 'nombre email');
  return lean ? q.lean() : q;
}

function pushHistorialEstado(tarea, estado, usuarioId, observaciones = '') {
  if (!Array.isArray(tarea.historialEstados)) tarea.historialEstados = [];
  tarea.historialEstados.push({
    estado,
    fecha: new Date(),
    usuario: usuarioId,
    observaciones: observaciones || '',
  });
  // Evita que el pre('save') duplique la misma transición
  if (!tarea.$locals) tarea.$locals = {};
  tarea.$locals.skipEstadoHistorial = true;
}

/**
 * @swagger
 * components:
 *   schemas:
 *     TareaConsorcio:
 *       type: object
 *       required:
 *         - titulo
 *         - descripcion
 *         - administradorConsorcio
 *         - precio
 *       properties:
 *         _id:
 *           type: string
 *           description: ID autogenerado de la tarea de consorcio
 *         titulo:
 *           type: string
 *           description: Título de la tarea de consorcio
 *         descripcion:
 *           type: string
 *           description: Descripción detallada de la tarea
 *         precio:
 *           type: number
 *           description: Presupuesto de la tarea
 *         estado:
 *           type: string
 *           enum: [presupuesto, confirmado, pendiente, en_progreso, completada, cancelada, PENDIENTE_PAGO, FACTURADO, PAGADO]
 *           description: Estado de la tarea de consorcio
 *         administradorConsorcio:
 *           type: string
 *           description: ID del administrador de consorcio asignado
 *         fotos:
 *           type: array
 *           description: Array de fotos adjuntas
 *         comprobantePago:
 *           type: object
 *           description: Información del comprobante de pago
 */

// Crear nueva tarea de consorcio
const createTareaConsorcio = async (req, res) => {
  try {
    if (!isPrivilegedAdmin(req.user) && req.user.rol !== 'adminConsorcio') {
      return res.status(403).json({
        message: 'No tienes permisos para crear tareas de consorcio',
      });
    }

    const { titulo, descripcion, precio, administradorConsorcio, cliente, direccion, fechaEjecucion, franja_horaria } = req.body;
    
    // Validaciones básicas
    if (!titulo || !descripcion || !administradorConsorcio) {
      return res.status(400).json({
        message: 'Faltan campos requeridos: título, descripción y administrador de consorcio'
      });
    }

    // El precio no es requerido cuando el AdminConsorcio crea la tarea
    if (precio !== undefined && (precio === null || precio === '' || isNaN(parseFloat(precio)))) {
      return res.status(400).json({
        message: 'El precio debe ser un número válido'
      });
    }

    // AdminConsorcio solo puede crear tareas asignadas a sí mismo
    const adminConsorcioId =
      req.user.rol === 'adminConsorcio'
        ? String(req.user._id)
        : String(administradorConsorcio);

    // Verificar que el administrador de consorcio exista y tenga el rol correcto
    const adminConsorcio = await Usuario.findById(adminConsorcioId);
    if (!adminConsorcio || adminConsorcio.rol !== 'adminConsorcio') {
      return res.status(400).json({
        message: 'El administrador de consorcio especificado no existe o no tiene el rol adecuado'
      });
    }

    // Generar número único.
    // Solo se consideran números puramente numéricos: tareas con otro formato
    // (p. ej. "DEMO-C-3003") no deben alterar la secuencia ni provocar duplicados.
    const lastTarea = await TareaConsorcio.findOne({ numero: /^\d+$/ }).sort({ numero: -1 });
    const lastNumber = lastTarea ? parseInt(lastTarea.numero, 10) : NaN;
    let nextNumber = !isNaN(lastNumber) ? lastNumber + 1 : 100000;

    let nuevaTarea;
    const MAX_INTENTOS = 5;
    for (let intento = 0; intento < MAX_INTENTOS; intento++) {
      nuevaTarea = new TareaConsorcio({
        numero: nextNumber.toString().padStart(6, '0'),
        titulo,
        descripcion,
        precio:
          req.user.rol === 'adminConsorcio'
            ? 0
            : precio !== undefined && precio !== ''
              ? parseFloat(precio)
              : 0,
        administradorConsorcio: adminConsorcioId,
        cliente: cliente || '',
        direccion: direccion || '',
        fechaEjecucion: fechaEjecucion || '',
        franja_horaria: franja_horaria || '',
        creadoPor: req.user.id,
        origen: 'sistema',
        estado: 'presupuesto'
      });

      try {
        await nuevaTarea.save();
        break;
      } catch (saveError) {
        // Colisión de número (p. ej. dos altas simultáneas): probar con el siguiente
        const esDuplicadoNumero = saveError && saveError.code === 11000 && saveError.keyPattern && saveError.keyPattern.numero;
        if (!esDuplicadoNumero || intento === MAX_INTENTOS - 1) throw saveError;
        nextNumber += 1;
      }
    }

    // Solo notificar / entrar al proceso si hay presupuesto > 0
    const precioFinal = nuevaTarea.precio || 0;
    if (precioFinal > 0 && adminConsorcio.notificationToken) {
      await sendNotification(
        adminConsorcio.notificationToken,
        'Nueva Tarea de Consorcio',
        `Se ha creado una nueva tarea: ${titulo}`,
        { taskId: nuevaTarea._id, type: 'nueva_tarea_consorcio' }
      );
    }

    const tareaCreada = await populateTareaConsorcio(nuevaTarea._id);

    res.status(201).json({
      message: 'Tarea de consorcio creada exitosamente',
      tarea: sanitizeTareaConsorcioForViewer(tareaCreada, req.user),
    });
  } catch (error) {
    console.error('Error al crear tarea de consorcio:', error);
    res.status(500).json({
      message: 'Error al crear la tarea de consorcio',
      error: error.message
    });
  }
};

/** Campos suficientes para tablas / acciones de listado (sin desglose ni historial). */
const CONSORCIO_LIST_SELECT = [
  'numero',
  'titulo',
  'cliente',
  'direccion',
  'precio',
  'estado',
  'fechaEjecucion',
  'tecnicos',
  'fotos.filename',
  'comprobantePago.filename',
  'comprobantesAdelanto',
  'fechaCreacion',
].join(' ');

/** Con ?detalle=1: campos extra para tableros, calendario y análisis (que recorren todas las tareas). */
const CONSORCIO_DETALLE_SELECT = [
  CONSORCIO_LIST_SELECT,
  'direccion',
  'franja_horaria',
  'administradorConsorcio',
  'createdAt',
  'historialEstados.estado',
  'historialEstados.fecha',
].join(' ');

/** Filtro base por rol (listado / resumen). */
function buildConsorcioRoleFilter(user, query = {}) {
  const filtro = {};
  if (user.rol === 'adminConsorcio') {
    filtro.administradorConsorcio = user._id;
  } else if (user.rol === 'usuario') {
    filtro.tecnicos = user._id;
  }
  if (query.estado) {
    filtro.estado = query.estado;
  }
  if (query.administradorConsorcio && isPrivilegedAdmin(user)) {
    filtro.administradorConsorcio = query.administradorConsorcio;
  }
  if (query.fechaDesde || query.fechaHasta) {
    filtro.fechaEjecucion = {};
    if (query.fechaDesde) filtro.fechaEjecucion.$gte = query.fechaDesde;
    if (query.fechaHasta) filtro.fechaEjecucion.$lte = query.fechaHasta;
  }
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const searchRegex = new RegExp(escaped, 'i');
    filtro.$or = [
      { numero: searchRegex },
      { titulo: searchRegex },
      { cliente: searchRegex },
      { direccion: searchRegex },
    ];
  }
  return filtro;
}

/** KPIs de consorcio sin devolver filas — Dashboard. */
const getTareasConsorcioResumen = async (req, res) => {
  try {
    const match = buildConsorcioRoleFilter(req.user, req.query);
    const byEstado = await TareaConsorcio.aggregate([
      { $match: match },
      { $group: { _id: '$estado', count: { $sum: 1 } } },
    ]);

    const counts = { total: 0, byEstado: {} };
    for (const row of byEstado) {
      const key = row._id || 'desconocido';
      counts.byEstado[key] = row.count;
      counts.total += row.count;
    }

    // Alias legacy del dashboard: "pendientes de confirmación" ≈ presupuesto
    counts.pendiente_confirmacion = counts.byEstado.presupuesto || 0;

    res.json({ success: true, data: counts });
  } catch (error) {
    console.error('Error al obtener resumen de consorcio:', error);
    res.status(500).json({
      message: 'Error al obtener el resumen de consorcio',
      error: error.message,
    });
  }
};

// Obtener todas las tareas de consorcio (con filtros por rol)
const getTareasConsorcio = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const detalle = req.query.detalle === '1';
    const maxLimit = detalle ? 1000 : 100;
    const limit = Math.min(maxLimit, Math.max(1, parseInt(String(req.query.limit || '10'), 10) || 10));
    const skip = (page - 1) * limit;
    const filtro = buildConsorcioRoleFilter(req.user, req.query);

    // Listado liviano: sin populate (el FE resuelve nombres desde /usuarios).
    const consulta = TareaConsorcio.find(filtro)
      .select(detalle ? CONSORCIO_DETALLE_SELECT : CONSORCIO_LIST_SELECT)
      .sort(detalle ? { fechaCreacion: -1, _id: -1 } : { fechaCreacion: -1 })
      .skip(skip)
      .limit(limit);
    if (detalle) {
      consulta
        .populate('administradorConsorcio', 'nombre email')
        .populate('tecnicos', 'nombre');
    }
    const tareas = await consulta.lean();

    if (detalle) {
      for (const t of tareas) {
        // Sin archivo cargado, Mongo puede devolver {} y se contaría como "con comprobante"
        if (!t.comprobantePago?.filename) t.comprobantePago = null;
      }
    }

    // Si la 1ª página no llena el límite, el total es trivial (evita count extra).
    let total;
    if (page === 1 && tareas.length < limit) {
      total = tareas.length;
    } else {
      total = await TareaConsorcio.countDocuments(filtro);
    }

    res.json({
      tareas: sanitizeTareaConsorcioForViewer(tareas, req.user),
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(total / limit) || 1,
        totalItems: total,
        itemsPerPage: limit,
      },
    });
  } catch (error) {
    console.error('Error al obtener tareas de consorcio:', error);
    res.status(500).json({
      message: 'Error al obtener las tareas de consorcio',
      error: error.message
    });
  }
};

// Obtener tarea de consorcio por ID
const getTareaConsorcioById = async (req, res) => {
  try {
    const { id } = req.params;
    
    const tarea = await populateTareaConsorcio(id, { lean: true });

    if (!tarea) {
      return res.status(404).json({
        message: 'Tarea de consorcio no encontrada'
      });
    }

    // Verificar permisos
    if (req.user.rol === 'adminConsorcio') {
      const adminId = tarea.administradorConsorcio?._id || tarea.administradorConsorcio;
      if (String(adminId) !== String(req.user._id)) {
        return res.status(403).json({
          message: 'No tienes permisos para ver esta tarea'
        });
      }
      if (!(Number(tarea.precio) > 0)) {
        return res.status(403).json({
          message: 'Esta tarea aún no tiene presupuesto y no está disponible'
        });
      }
    }

    if (req.user.rol === 'usuario' && 
        !tarea.tecnicos.some(tecnico => String(tecnico._id || tecnico) === String(req.user._id))) {
      return res.status(403).json({
        message: 'No tienes permisos para ver esta tarea'
      });
    }

    res.json({ tarea: sanitizeTareaConsorcioForViewer(tarea, req.user) });
  } catch (error) {
    console.error('Error al obtener tarea de consorcio:', error);
    res.status(500).json({
      message: 'Error al obtener la tarea de consorcio',
      error: error.message
    });
  }
};

// Actualizar tarea de consorcio
const updateTareaConsorcio = async (req, res) => {
  try {
    const { id } = req.params;

    const tarea = await TareaConsorcio.findById(id);
    if (!tarea) {
      return res.status(404).json({
        message: 'Tarea de consorcio no encontrada'
      });
    }

    const isAdmin = isPrivilegedAdmin(req.user);
    const isAdminConsorcio =
      req.user.rol === 'adminConsorcio' &&
      String(tarea.administradorConsorcio) === String(req.user._id);
    const isTecnico =
      req.user.rol === 'usuario' &&
      tarea.tecnicos.some((tecnico) => String(tecnico) === String(req.user._id));

    if (!isAdmin && !isAdminConsorcio && !isTecnico) {
      return res.status(403).json({
        message: 'No tienes permisos para actualizar esta tarea'
      });
    }

    const allowed = isAdmin
      ? ADMIN_UPDATE_FIELDS
      : isAdminConsorcio
        ? ADMIN_CONSORCIO_UPDATE_FIELDS
        : TECNICO_UPDATE_FIELDS;

    const updateData = pickAllowedFields(req.body, allowed);

    // Validar cambios de estado según el rol
    if (updateData.estado) {
      const estadosPermitidos = {
        admin: ['confirmado', 'pendiente', 'PENDIENTE_PAGO', 'FACTURADO', 'PAGADO', 'en_progreso', 'completada', 'cancelada', 'presupuesto'],
        super_admin: ['confirmado', 'pendiente', 'PENDIENTE_PAGO', 'FACTURADO', 'PAGADO', 'en_progreso', 'completada', 'cancelada', 'presupuesto'],
        adminConsorcio: ['confirmado', 'pendiente', 'cancelada'],
        usuario: ['en_progreso', 'completada']
      };

      if (
        !isAdmin &&
        !estadosPermitidos[req.user.rol]?.includes(updateData.estado)
      ) {
        return res.status(403).json({
          message: 'No tienes permisos para cambiar a este estado'
        });
      }
    }

    // adminConsorcio solo acepta presupuesto si precio > 0
    if (
      isAdminConsorcio &&
      updateData.estado === 'confirmado' &&
      !(Number(tarea.precio) > 0)
    ) {
      return res.status(400).json({
        message: 'No se puede aceptar una tarea sin presupuesto'
      });
    }

    // administradorConsorcio: solo admin/super_admin puede reasignarlo.
    if (Object.prototype.hasOwnProperty.call(updateData, 'administradorConsorcio')) {
      const adminId = updateData.administradorConsorcio;
      const adminIdStr = adminId == null ? '' : String(adminId).trim();

      if (!adminIdStr || !mongoose.Types.ObjectId.isValid(adminIdStr)) {
        delete updateData.administradorConsorcio;
      } else if (!isAdmin) {
        delete updateData.administradorConsorcio;
      } else {
        const adminConsorcio = await Usuario.findById(adminIdStr);
        if (!adminConsorcio || adminConsorcio.rol !== 'adminConsorcio') {
          return res.status(400).json({
            message: 'El administrador de consorcio especificado no existe o no tiene el rol adecuado'
          });
        }
        updateData.administradorConsorcio = adminIdStr;
      }
    }

    if (Object.prototype.hasOwnProperty.call(updateData, 'precio')) {
      const precioNum = roundMoney(updateData.precio);
      if (!Number.isFinite(precioNum) || precioNum < 0) {
        return res.status(400).json({ message: 'El presupuesto debe ser un número ≥ 0' });
      }
      updateData.precio = precioNum;
      updateData.presupuestoOrigen = 'manual';
    }

    let syncTecnicosIds = null;
    if (Object.prototype.hasOwnProperty.call(updateData, 'tecnicos')) {
      if (!Array.isArray(updateData.tecnicos)) {
        return res.status(400).json({ message: 'tecnicos debe ser un array' });
      }
      updateData.tecnicos = updateData.tecnicos
        .map((t) => (t && t._id ? String(t._id) : String(t || '').trim()))
        .filter((t) => mongoose.Types.ObjectId.isValid(t));
      syncTecnicosIds = updateData.tecnicos;
    }

    const prevEstado = tarea.estado;
    const prevPrecio = Number(tarea.precio) || 0;

    Object.assign(tarea, updateData);
    tarea.fechaModificacion = new Date();

    // Técnicos de la tarea ↔ mano de obra (filas sin costo por cada uno)
    if (syncTecnicosIds) {
      const namesById = {};
      if (syncTecnicosIds.length) {
        const users = await Usuario.find({ _id: { $in: syncTecnicosIds } }).select('nombre');
        for (const u of users) namesById[String(u._id)] = u.nombre;
      }
      const synced = syncManoObraWithTaskTecnicos(
        tarea.desgloseTrabajos,
        syncTecnicosIds,
        namesById
      );
      tarea.desgloseTrabajos = synced.trabajos;
      tarea.tecnicos = synced.tecnicos;
    }

    if (updateData.estado && updateData.estado !== prevEstado) {
      let obs = '';
      if (isAdminConsorcio && updateData.estado === 'confirmado') {
        obs = 'Presupuesto aceptado por administrador de consorcio';
        tarea.presupuestoAceptadoAt = new Date();
      }
      if (isAdminConsorcio && updateData.estado === 'cancelada') {
        obs = 'Presupuesto rechazado / cancelado por administrador de consorcio';
      }
      pushHistorialEstado(tarea, updateData.estado, req.user._id, obs);
    }

    // Si admin sube el presupuesto de 0 a >0, entra al proceso (queda en presupuesto)
    if (
      isAdmin &&
      Object.prototype.hasOwnProperty.call(updateData, 'precio') &&
      prevPrecio <= 0 &&
      Number(tarea.precio) > 0 &&
      tarea.estado === 'presupuesto'
    ) {
      pushHistorialEstado(
        tarea,
        'presupuesto',
        req.user._id,
        'Presupuesto cargado: inicia proceso con administrador de consorcio'
      );
    }

    await tarea.save();
    const tareaActualizada = await populateTareaConsorcio(tarea._id);

    res.json({
      message: 'Tarea de consorcio actualizada exitosamente',
      tarea: sanitizeTareaConsorcioForViewer(tareaActualizada, req.user),
    });
  } catch (error) {
    console.error('Error al actualizar tarea de consorcio:', error);
    res.status(500).json({
      message: 'Error al actualizar la tarea de consorcio',
      error: error.message
    });
  }
};

/**
 * Guardar costos (desglose): mano de obra + materiales/gastos.
 * - Si suma <= presupuesto: se guarda; ganancia = presupuesto - suma (sin tocar precio).
 * - Si suma > presupuesto: requiere confirmarRecalculo para subir presupuesto y volver a aceptación.
 * Body: { trabajos?, gastos?, confirmarRecalculo?: boolean }
 */
const updateDesgloseTareaConsorcio = async (req, res) => {
  try {
    if (!isPrivilegedAdmin(req.user)) {
      return res.status(403).json({
        message: 'Solo administradores pueden editar los gastos / desglose',
      });
    }

    const { id } = req.params;
    const tarea = await TareaConsorcio.findById(id);
    if (!tarea) {
      return res.status(404).json({ message: 'Tarea de consorcio no encontrada' });
    }

    let trabajos;
    let gastos;
    try {
      ({ trabajos, gastos } = parseDesgloseBody(req.body));
    } catch (parseErr) {
      return res.status(400).json({ message: parseErr.message });
    }

    const suma = sumDesglose(trabajos, gastos);
    const precioActual = roundMoney(tarea.precio);
    const confirmarRecalculo = Boolean(req.body.confirmarRecalculo);
    const superaPresupuesto = suma > precioActual && !moneyEquals(suma, precioActual);
    const ganancia = roundMoney(precioActual - suma);

    // Solo si los costos superan el presupuesto hace falta subir el presupuesto
    if (superaPresupuesto && !confirmarRecalculo) {
      return res.status(409).json({
        message:
          precioActual <= 0
            ? 'No hay presupuesto cargado y los costos son mayores a 0. Confirmá para usar esa suma como presupuesto e iniciar el proceso.'
            : 'Los costos superan el presupuesto. Confirmá para subir el presupuesto a esa suma y volver a pedir aceptación al administrador de consorcio.',
        code: 'REQUIERE_CONFIRMACION_RECALCULO',
        requiereConfirmacion: true,
        sumaDesglose: suma,
        precioActual,
        ganancia,
        superaPresupuesto: true,
        iniciaProceso: precioActual <= 0 && suma > 0,
      });
    }

    tarea.desgloseTrabajos = trabajos;
    tarea.desgloseGastos = gastos;
    // Mano de obra → técnicos de la tarea
    tarea.tecnicos = collectTecnicosFromTrabajos(trabajos);
    tarea.fechaModificacion = new Date();

    let recalculoAplicado = false;
    let procesoIniciado = false;

    if (superaPresupuesto && confirmarRecalculo) {
      const prevEstado = tarea.estado;
      tarea.precio = suma;
      tarea.presupuestoOrigen = 'manual';
      tarea.presupuestoVersion = (Number(tarea.presupuestoVersion) || 1) + 1;
      tarea.presupuestoAceptadoAt = undefined;

      if (suma > 0) {
        if (prevEstado !== 'presupuesto') {
          tarea.estado = 'presupuesto';
        }
        if (precioActual <= 0) procesoIniciado = true;
        pushHistorialEstado(
          tarea,
          'presupuesto',
          req.user._id,
          precioActual <= 0
            ? `Presupuesto definido desde costos ($${suma}). Inicia proceso.`
            : `Presupuesto elevado a $${suma} porque los costos lo superaban. Se requiere nueva aceptación.`
        );
      }
      recalculoAplicado = true;
    }

    await tarea.save();
    const populated = await populateTareaConsorcio(tarea._id);
    const precioFinal = roundMoney(populated.precio);
    const gananciaFinal = roundMoney(precioFinal - suma);

    res.json({
      message: recalculoAplicado
        ? procesoIniciado
          ? 'Gastos guardados. Presupuesto definido e inicia el proceso.'
          : 'Gastos guardados. Presupuesto actualizado; el administrador de consorcio debe volver a aceptar.'
        : 'Gastos guardados correctamente',
      tarea: sanitizeTareaConsorcioForViewer(populated, req.user),
      meta: {
        sumaDesglose: suma,
        precio: precioFinal,
        ganancia: gananciaFinal,
        recalculoAplicado,
        procesoIniciado: Boolean(procesoIniciado),
      },
    });
  } catch (error) {
    console.error('Error al actualizar desglose de consorcio:', error);
    res.status(500).json({
      message: 'Error al actualizar los gastos',
      error: error.message,
    });
  }
};

/**
 * Guardar adelantos / cobranzas (solo admin / super_admin).
 * Body: { adelantos: [{ concepto, importe, fecha?, observaciones? }] }
 */
const updateCobranzasTareaConsorcio = async (req, res) => {
  try {
    if (!isPrivilegedAdmin(req.user)) {
      return res.status(403).json({
        message: 'Solo administradores pueden editar cobranzas',
      });
    }

    const { id } = req.params;
    const tarea = await TareaConsorcio.findById(id);
    if (!tarea) {
      return res.status(404).json({ message: 'Tarea de consorcio no encontrada' });
    }

    let adelantos;
    try {
      adelantos = parseAdelantosBody(req.body);
    } catch (parseErr) {
      return res.status(400).json({ message: parseErr.message });
    }

    tarea.adelantos = adelantos;
    tarea.fechaModificacion = new Date();
    await tarea.save();

    const populated = await populateTareaConsorcio(tarea._id);
    const precio = roundMoney(populated.precio);
    const cobrado = sumAdelantos(adelantos);
    const saldo = roundMoney(precio - cobrado);

    res.json({
      message: 'Cobranzas actualizadas',
      tarea: sanitizeTareaConsorcioForViewer(populated, req.user),
      meta: {
        presupuesto: precio,
        totalAdelantos: cobrado,
        saldoPorCobrar: saldo,
      },
    });
  } catch (error) {
    console.error('Error al actualizar cobranzas de consorcio:', error);
    res.status(500).json({
      message: 'Error al actualizar cobranzas',
      error: error.message,
    });
  }
};

// Subir fotos a tarea de consorcio
const uploadFotos = async (req, res) => {
  try {
    const { id } = req.params;
    
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        message: 'No se han subido fotos'
      });
    }

    const tarea = await TareaConsorcio.findById(id);
    if (!tarea) {
      return res.status(404).json({
        message: 'Tarea de consorcio no encontrada'
      });
    }

    // Verificar permisos
    const puedeSubirFotos =
      isPrivilegedAdmin(req.user) ||
      (req.user.rol === 'adminConsorcio' &&
       tarea.administradorConsorcio.toString() === req.user._id.toString());

    if (!puedeSubirFotos) {
      return res.status(403).json({
        message: 'No tienes permisos para subir fotos a esta tarea'
      });
    }

    // Procesar y optimizar imágenes subidas
    const nuevasFotos = await Promise.all(
      req.files.map(async (file) => {
        const opt = await optimizeUploadedImage(file.path, file.mimetype);
        return {
          filename: file.filename,
          originalName: file.originalname,
          path: file.path,
          mimetype: file.mimetype,
          size: opt?.size ?? file.size,
          uploadDate: new Date(),
        };
      })
    );

    // Agregar fotos a la tarea
    tarea.fotos.push(...nuevasFotos);
    await tarea.save();
    consorcioPhotoAccessCache.invalidatePrefix(`${tarea._id}:`);

    res.json({
      message: 'Fotos subidas exitosamente',
      fotos: nuevasFotos
    });
  } catch (error) {
    console.error('Error al subir fotos:', error);
    res.status(500).json({
      message: 'Error al subir las fotos',
      error: error.message
    });
  }
};

// Subir comprobante de pago
const uploadComprobantePago = async (req, res) => {
  try {
    const { id } = req.params;
    
    if (!req.file) {
      return res.status(400).json({
        message: 'No se ha subido comprobante de pago'
      });
    }

    const tarea = await TareaConsorcio.findById(id);
    if (!tarea) {
      return res.status(404).json({
        message: 'Tarea de consorcio no encontrada'
      });
    }

    // Solo AdminConsorcio puede subir comprobante
    if (req.user.rol !== 'adminConsorcio' || 
        tarea.administradorConsorcio.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        message: 'No tienes permisos para subir comprobante a esta tarea'
      });
    }

    const tipoPago = req.body?.tipoPago === 'adelanto' ? 'adelanto' : 'total';
    const importeRaw = req.body?.importe !== undefined && req.body?.importe !== '' ? Number(req.body.importe) : 0;
    const importe = Number.isFinite(importeRaw) && importeRaw >= 0 ? importeRaw : 0;
    const observaciones = typeof req.body?.observaciones === 'string' ? req.body.observaciones.trim() : '';

    const optComp = await optimizeUploadedImage(req.file.path, req.file.mimetype);
    const comprobanteData = {
      filename: req.file.filename,
      originalName: req.file.originalname,
      path: req.file.path,
      url: `/uploads/comprobantes/${req.file.filename}`,
      mimetype: req.file.mimetype,
      size: optComp?.size ?? req.file.size,
      uploadDate: new Date(),
      importe,
      observaciones,
      estadoValidacion: 'pendiente'
    };

    if (tipoPago === 'adelanto') {
      if (!Array.isArray(tarea.comprobantesAdelanto)) {
        tarea.comprobantesAdelanto = [];
      }
      tarea.comprobantesAdelanto.push(comprobanteData);
      // Un comprobante de adelanto / pago parcial NO cierra ni cambia el estado de la tarea
    } else {
      tarea.comprobantePago = comprobanteData;
      // Solo pasa a FACTURADO si ya estaba en PENDIENTE_PAGO; en otros estados no cierra la tarea automáticamente
      if (tarea.estado === 'PENDIENTE_PAGO') {
        tarea.estado = 'FACTURADO';
      }
    }
    await tarea.save();

    // Notificar al admin para validar (no bloqueante: no demora la respuesta del upload)
    Usuario.find({ rol: { $in: ['admin', 'super_admin'] } })
      .select('notificationToken')
      .lean()
      .then((admins) =>
        Promise.allSettled(
          admins
            .filter((admin) => admin.notificationToken)
            .map((admin) =>
              sendNotification(
                admin.notificationToken,
                tipoPago === 'adelanto' ? 'Comprobante de Adelanto Subido' : 'Comprobante de Pago Subido',
                tipoPago === 'adelanto'
                  ? `Se ha subido un comprobante de adelanto para la tarea ${tarea.numero}`
                  : `Se ha subido un comprobante de pago para la tarea ${tarea.numero}`,
                { taskId: tarea._id, type: 'comprobante_pago' }
              )
            )
        )
      )
      .catch((err) => console.error('Error notificando comprobante:', err?.message));

    res.json({
      message:
        tipoPago === 'adelanto'
          ? 'Comprobante de adelanto subido exitosamente'
          : 'Comprobante de pago subido exitosamente',
      tipoPago,
      estado: tarea.estado,
      comprobante: comprobanteData,
      comprobantePago: tarea.comprobantePago,
      comprobantesAdelanto: tarea.comprobantesAdelanto || [],
    });
  } catch (error) {
    console.error('Error al subir comprobante de pago:', error);
    res.status(500).json({
      message: 'Error al subir el comprobante de pago',
      error: error.message
    });
  }
};

// Validar comprobante de pago (solo admin)
const validarComprobantePago = async (req, res) => {
  try {
    if (!isPrivilegedAdmin(req.user)) {
      return res.status(403).json({
        message: 'Solo administradores pueden validar comprobantes',
      });
    }

    const { id } = req.params;
    const { estadoValidacion, observaciones } = req.body;

    if (!['aprobado', 'rechazado'].includes(estadoValidacion)) {
      return res.status(400).json({
        message: 'Estado de validación inválido'
      });
    }

    const tarea = await TareaConsorcio.findById(id);
    if (!tarea) {
      return res.status(404).json({
        message: 'Tarea de consorcio no encontrada'
      });
    }

    if (!tarea.comprobantePago) {
      return res.status(400).json({
        message: 'La tarea no tiene comprobante de pago'
      });
    }

    // Actualizar validación
    tarea.comprobantePago.estadoValidacion = estadoValidacion;
    tarea.comprobantePago.fechaValidacion = new Date();
    tarea.comprobantePago.validadoPor = req.user._id;

    if (estadoValidacion === 'aprobado') {
      tarea.estado = 'FACTURADO';
    } else {
      tarea.estado = 'confirmado'; // Vuelve a estado anterior para que corrija
    }

    await tarea.save();

    // Notificar al AdminConsorcio
    const adminConsorcio = await Usuario.findById(tarea.administradorConsorcio);
    if (adminConsorcio && adminConsorcio.notificationToken) {
      const mensaje = estadoValidacion === 'aprobado' 
        ? 'Comprobante aprobado. Pago validado.'
        : 'Comprobante rechazado. Por favor corrija y suba nuevamente.';
      
      await sendNotification(
        adminConsorcio.notificationToken,
        estadoValidacion === 'aprobado' ? 'Comprobante Aprobado' : 'Comprobante Rechazado',
        mensaje,
        { taskId: tarea._id, type: 'validacion_comprobante' }
      );
    }

    res.json({
      message: `Comprobante ${estadoValidacion} exitosamente`,
      tarea
    });
  } catch (error) {
    console.error('Error al validar comprobante de pago:', error);
    res.status(500).json({
      message: 'Error al validar el comprobante de pago',
      error: error.message
    });
  }
};

// Eliminar tarea de consorcio
const deleteTareaConsorcio = async (req, res) => {
  try {
    const { id } = req.params;

    // Solo admin / super_admin pueden eliminar
    if (!isPrivilegedAdmin(req.user)) {
      return res.status(403).json({
        message: 'No tienes permisos para eliminar esta tarea'
      });
    }

    const tarea = await TareaConsorcio.findByIdAndDelete(id).select('_id').lean();
    if (!tarea) {
      return res.status(404).json({
        message: 'Tarea de consorcio no encontrada'
      });
    }

    res.json({
      message: 'Tarea de consorcio eliminada exitosamente'
    });
  } catch (error) {
    console.error('Error al eliminar tarea de consorcio:', error);
    res.status(500).json({
      message: 'Error al eliminar la tarea de consorcio',
      error: error.message
    });
  }
};

// Obtener tareas de consorcio para calendario
const getTareasConsorcioCalendario = async (req, res) => {
  try {
    const { startDate, endDate, administradorConsorcio } = req.query;
    
    let filtro = {};
    
    // Filtrar por rango de fechas
    if (startDate && endDate) {
      filtro.fechaEjecucion = {
        $gte: startDate,
        $lte: endDate
      };
    }

    // Filtrar según el rol
    if (req.user.rol === 'adminConsorcio') {
      filtro.administradorConsorcio = req.user._id;
    } else if (req.user.rol === 'usuario') {
      filtro.tecnicos = req.user._id;
    }
    
    if (administradorConsorcio && isPrivilegedAdmin(req.user)) {
      filtro.administradorConsorcio = administradorConsorcio;
    }

    const tareas = await TareaConsorcio.find(filtro)
      .populate('administradorConsorcio', 'nombre email')
      .populate('tecnicos', 'nombre email')
      .select('numero titulo fechaEjecucion franja_horaria estado administradorConsorcio tecnicos')
      .sort({ fechaEjecucion: 1 })
      .lean();

    // Formatear para calendario
    const eventosCalendario = tareas.map(tarea => ({
      id: tarea._id,
      title: `${tarea.numero} - ${tarea.titulo}`,
      start: tarea.fechaEjecucion,
      backgroundColor: tarea.estado === 'completada' ? '#28a745' : 
                      tarea.estado === 'en_progreso' ? '#ffc107' : 
                      tarea.estado === 'PENDIENTE_PAGO' ? '#dc3545' : '#17a2b8',
      extendedProps: {
        numero: tarea.numero,
        estado: tarea.estado,
        administradorConsorcio: tarea.administradorConsorcio,
        tecnicos: tarea.tecnicos,
        franja_horaria: tarea.franja_horaria
      }
    }));

    res.json(eventosCalendario);
  } catch (error) {
    console.error('Error al obtener tareas para calendario:', error);
    res.status(500).json({
      message: 'Error al obtener las tareas para el calendario',
      error: error.message
    });
  }
};

// Obtener tareas asignadas al técnico actual
const getMisTareas = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;
    
    // Construir filtros
    let filtro = { tecnicos: req.user._id };
    
    // Filtro por estado si se proporciona
    if (req.query.estado) {
      filtro.estado = req.query.estado;
    }
    
    // Filtro por búsqueda si se proporciona
    if (req.query.search) {
      const searchRegex = new RegExp(req.query.search, 'i');
      filtro.$or = [
        { titulo: searchRegex },
        { descripcion: searchRegex },
        { cliente: searchRegex },
        { direccion: searchRegex }
      ];
    }
    
    // Obtener tareas paginadas y total en paralelo, livianas (.lean() sin historial/fotos pesados)
    const [tareas, total] = await Promise.all([
      TareaConsorcio.find(filtro)
        .select('-historialEstados -fotos')
        .populate('administradorConsorcio', 'nombre')
        .populate('tecnicos', 'nombre')
        .populate('creadoPor', 'nombre')
        .sort({ fechaCreacion: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      TareaConsorcio.countDocuments(filtro),
    ]);
    
    res.json({
      tasks: sanitizeTareaConsorcioForViewer(tareas, req.user),
      total,
      page,
      totalPages: Math.ceil(total / limit),
      hasMore: skip + limit < total
    });
    
  } catch (error) {
    console.error('Error al obtener mis tareas:', error);
    res.status(500).json({
      message: 'Error al obtener las tareas asignadas',
      error: error.message
    });
  }
};

// Eliminar una foto específica
const deleteFoto = async (req, res) => {
  try {
    const { id, photoFilename } = req.params;

    // Validar que la tarea exista
    const tarea = await TareaConsorcio.findById(id);
    if (!tarea) {
      return res.status(404).json({
        message: 'Tarea de consorcio no encontrada'
      });
    }

    // Verificar permisos
    const puedeEliminarFotos =
      isPrivilegedAdmin(req.user) ||
      (req.user.rol === 'adminConsorcio' &&
       tarea.administradorConsorcio.toString() === req.user._id.toString());

    if (!puedeEliminarFotos) {
      return res.status(403).json({
        message: 'No tienes permisos para eliminar fotos de esta tarea'
      });
    }

    // Encontrar la foto en la tarea
    const fotoIndex = tarea.fotos.findIndex(foto => foto.filename === photoFilename);
    if (fotoIndex === -1) {
      return res.status(404).json({
        message: 'Foto no encontrada'
      });
    }

    // Eliminar el archivo físico (prevenir path traversal)
    const fs = require('fs').promises;
    const path = require('path');
    const safeFilename = path.basename(photoFilename);
    const fotosRoot = path.resolve(process.cwd(), 'uploads', 'consorcio', 'fotos');
    const fotoPath = path.resolve(fotosRoot, safeFilename);
    if (!fotoPath.startsWith(fotosRoot + path.sep)) {
      return res.status(400).json({ message: 'Nombre de archivo inválido' });
    }
    
    try {
      deleteThumbnailsFor(fotoPath);
      await fs.unlink(fotoPath);
    } catch (error) {
      console.error('Error al eliminar archivo físico:', error);
      // Continuar aunque no se pueda eliminar el archivo físico
    }

    // Eliminar la foto de la base de datos
    tarea.fotos.splice(fotoIndex, 1);
    await tarea.save();
    consorcioPhotoAccessCache.invalidatePrefix(`${tarea._id}:`);

    res.json({
      message: 'Foto eliminada exitosamente'
    });
  } catch (error) {
    console.error('Error al eliminar foto:', error);
    res.status(500).json({
      message: 'Error al eliminar la foto',
      error: error.message
    });
  }
};

const canViewTareaConsorcioFiles = (tarea, user) => {
  if (!tarea || !user) return false;
  if (isPrivilegedAdmin(user)) return true;
  const uid = (user._id || user.id).toString();
  if (
    user.rol === 'adminConsorcio' &&
    tarea.administradorConsorcio &&
    tarea.administradorConsorcio.toString() === uid
  ) {
    return true;
  }
  if (
    user.rol === 'usuario' &&
    Array.isArray(tarea.tecnicos) &&
    tarea.tecnicos.some((t) => (t?._id || t)?.toString() === uid)
  ) {
    return true;
  }
  return false;
};

// Servir foto de tarea consorcio de forma autenticada (soporta ?thumb=1 para miniaturas livianas)
const getFoto = async (req, res) => {
  try {
    const { id, photoFilename } = req.params;
    const cacheKey = `${id}:${req.user._id}:${req.user.rol}`;
    let cached = consorcioPhotoAccessCache.get(cacheKey);
    if (!cached) {
      const tarea = await TareaConsorcio.findById(id)
        .select('administradorConsorcio tecnicos fotos')
        .lean();
      if (!tarea) {
        return res.status(404).json({ message: 'Tarea de consorcio no encontrada' });
      }
      if (!canViewTareaConsorcioFiles(tarea, req.user)) {
        return res.status(403).json({ message: 'No autorizado para ver fotos de esta tarea' });
      }
      cached = { fotos: tarea.fotos || [] };
      consorcioPhotoAccessCache.set(cacheKey, cached);
    }

    const path = require('path');
    const fs = require('fs');
    const safeFilename = path.basename(photoFilename);
    const foto = (cached.fotos || []).find((f) => f.filename === safeFilename);
    if (!foto) {
      return res.status(404).json({ message: 'Foto no encontrada' });
    }

    const uploadsRoot = path.resolve(process.cwd(), 'uploads');
    const candidate = foto.path
      ? path.resolve(process.cwd(), foto.path)
      : path.resolve(uploadsRoot, 'consorcio', 'fotos', safeFilename);

    if (!candidate.startsWith(uploadsRoot + path.sep) || !fs.existsSync(candidate)) {
      return res.status(404).json({ message: 'Archivo de foto no encontrado' });
    }

    if (req.query.thumb === '1') {
      const { filePath, contentType } = await getOrCreateThumbnail(candidate, { width: 420 });
      return sendCachedFile(res, filePath, { contentType });
    }

    return sendCachedFile(res, candidate, { contentType: foto.mimetype || null });
  } catch (error) {
    console.error('Error al servir foto de consorcio:', error);
    res.status(500).json({ message: 'Error al obtener la foto' });
  }
};

// Servir comprobante de pago de tarea consorcio de forma autenticada
const getComprobantePago = async (req, res) => {
  try {
    const { id } = req.params;
    const tarea = await TareaConsorcio.findById(id)
      .select('administradorConsorcio tecnicos comprobantePago comprobantesAdelanto')
      .lean();
    if (!tarea) {
      return res.status(404).json({ message: 'Tarea de consorcio no encontrada' });
    }
    if (!canViewTareaConsorcioFiles(tarea, req.user)) {
      return res.status(403).json({ message: 'No autorizado para ver el comprobante de esta tarea' });
    }
    const requestedFilename = typeof req.query?.filename === 'string' ? req.query.filename : '';
    let targetComp = null;
    if (requestedFilename) {
      targetComp = (tarea.comprobantesAdelanto || []).find((c) => c.filename === requestedFilename);
      if (!targetComp && tarea.comprobantePago?.filename === requestedFilename) {
        targetComp = tarea.comprobantePago;
      }
    } else {
      targetComp = tarea.comprobantePago;
    }

    if (!targetComp || (!targetComp.path && !targetComp.filename)) {
      return res.status(404).json({ message: 'Comprobante no encontrado' });
    }

    const path = require('path');
    const fs = require('fs');
    const uploadsRoot = path.resolve(process.cwd(), 'uploads');
    const safeFilename = targetComp.filename
      ? path.basename(targetComp.filename)
      : null;
    const candidate = targetComp.path
      ? path.resolve(process.cwd(), targetComp.path)
      : path.resolve(uploadsRoot, 'consorcio', 'comprobantes', safeFilename);

    if (!candidate.startsWith(uploadsRoot + path.sep) || !fs.existsSync(candidate)) {
      return res.status(404).json({ message: 'Archivo de comprobante no encontrado' });
    }

    if (req.query.thumb === '1' && String(targetComp.mimetype || '').startsWith('image/')) {
      const { filePath, contentType } = await getOrCreateThumbnail(candidate, { width: 420 });
      return sendCachedFile(res, filePath, { contentType });
    }

    return sendCachedFile(res, candidate, { contentType: targetComp.mimetype || null });
  } catch (error) {
    console.error('Error al servir comprobante de consorcio:', error);
    res.status(500).json({ message: 'Error al obtener el comprobante' });
  }
};

module.exports = {
  createTareaConsorcio,
  getTareasConsorcio,
  getTareasConsorcioResumen,
  getTareaConsorcioById,
  updateTareaConsorcio,
  updateDesgloseTareaConsorcio,
  updateCobranzasTareaConsorcio,
  uploadFotos,
  uploadComprobantePago,
  validarComprobantePago,
  deleteTareaConsorcio,
  getTareasConsorcioCalendario,
  getMisTareas,
  deleteFoto,
  getFoto,
  getComprobantePago
};
