const Tarea = require('../models/Tarea');
const ActividadLog = require('../models/ActividadLog');
const TareaLiquidacion = require('../models/TareaLiquidacion');
const Usuario = require('../models/User');
const Material = require('../models/Material');
const { tareaSchema, sanitizeTareaBody } = require('../utils/validators');
const mongoose = require('mongoose');
const Subscription = require('../models/Subscription');
const { sendNotification } = require('../utils/push');
const { normalizeAddress } = require('../utils/addressNormalizer');
const { isPrivilegedAdmin } = require('../utils/roles');
const {
  parseHmToMinutes,
  rankTecnicos,
} = require('../utils/tecnicoRecommend');

const fs = require('fs');
const path = require('path');
const { generateInformeSeguroPdf } = require('../utils/informeSeguroPdf');
const { registrarActividad } = require('../utils/actividadLogger');
const { crearAvisoSistema } = require('./aviso.controller');
const { getEspecialidadesMap, getProveedoresMap } = require('../utils/catalogCache');
const { buildPeriodoTareaFilter } = require('../utils/periodoFilter');
const {
  optimizeUploadedImage,
  getOrCreateThumbnail,
  deleteThumbnailsFor,
  sendCachedFile,
  createShortTtlCache,
} = require('../utils/imageOptimizer');

// Caché corto (30s) para evitar 6 queries idénticas a Atlas al abrir una tarea con varias fotos
const informePhotoAccessCache = createShortTtlCache(30_000, 400);

/** Envía una notificación push (no bloqueante) a todos los técnicos asignados a la tarea. */
const notifyAssignedTecnicos = async (tarea, payload, extraTecnicos = []) => {
  try {
    const rawList = [...(tarea?.tecnicos || []), ...(extraTecnicos || [])];
    const ids = Array.from(
      new Set(
        rawList
          .map((t) => {
            if (!t) return null;
            if (typeof t === 'string') return t;
            if (typeof t.toHexString === 'function') return t.toHexString();
            if (t._id) return String(t._id);
            return String(t);
          })
          .filter(Boolean)
      )
    );
    if (!ids.length) return;
    const subscriptions = await Subscription.find({ user: { $in: ids } });
    if (!subscriptions.length) return;
    await Promise.all(subscriptions.map((sub) => sendNotification(sub, payload)));
  } catch (err) {
    console.error('Error enviando push a técnicos:', err?.message || err);
  }
};

/** El técnico nunca debe ver proveedor, cuentaCliente (IKE/Vaitty), ni datos internos/comerciales. */
function stripProveedorFromTask(task) {
  if (!task) return task;
  const obj = typeof task.toObject === 'function' ? task.toObject({ virtuals: true }) : { ...task };
  delete obj.proveedor;
  delete obj.cuentaCliente;
  delete obj.grupoOrigen;
  delete obj.mensajeOriginal;
  delete obj.tipoResolucion;
  return obj;
}

function sanitizeTareasProveedor(data, user) {
  if (isPrivilegedAdmin(user)) return data;
  if (Array.isArray(data)) return data.map(stripProveedorFromTask);
  return stripProveedorFromTask(data);
}

/**
 * @swagger
 * components:
 *   schemas:
 *     Tarea:
 *       type: object
 *       required:
 *         - titulo
 *         - descripcion
 *         - fechaEjecucion
 *       properties:
 *         _id:
 *           type: string
 *           description: ID autogenerado de la tarea
 *         titulo:
 *           type: string
 *           description: Título de la tarea
 *         descripcion:
 *           type: string
 *           description: Descripción detallada de la tarea
 *         fechaEjecucion:
 *           type: string
 *           format: date
 *           description: Fecha de ejecución de la tarea
 *         estado:
 *           type: string
 *           enum: [pendiente, en_progreso, completada, cancelada]
 *           description: Estado de la tarea
 *         creadoPor:
 *           type: string
 *           description: ID del usuario que creó la tarea
 */

/**
 * @swagger
 * /tareas:
 *   get:
 *     summary: Obtener todas las tareas
 *     tags: [Tareas]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Lista de tareas
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Tarea'
 *   post:
 *     summary: Crear una nueva tarea
 *     tags: [Tareas]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - titulo
 *               - descripcion
 *               - fechaEjecucion
 *             properties:
 *               titulo:
 *                 type: string
 *               descripcion:
 *                 type: string
 *               fechaEjecucion:
 *                 type: string
 *                 format: date
 *     responses:
 *       201:
 *         description: Tarea creada exitosamente
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Tarea'
 *       400:
 *         description: Error de validación
 */
// Crear tarea
exports.createTarea = async (req, res) => {
  const body = sanitizeTareaBody(req.body);
  const { error, value } = tareaSchema.validate(body, { abortEarly: false });
  if (error) {
    const details = error.details.map((d) => d.message).join(' · ');
    return res.status(400).json({ message: details, error: details });
  }
  try {
    // Procesar la fecha de ejecución para evitar problemas de zona horaria
    let datosAjustados = { ...value };
    
    if (datosAjustados.fechaEjecucion && typeof datosAjustados.fechaEjecucion === 'string') {
      // Si la fecha viene en formato YYYY-MM-DD (sin tiempo)
      if (!datosAjustados.fechaEjecucion.includes('T')) {
        // Mantener el formato de string para evitar conversión automática a UTC
        console.log('Fecha de ejecución recibida (string):', datosAjustados.fechaEjecucion);
      } else {
        // Si viene en formato ISO, convertir a Date
        console.log('Fecha de ejecución recibida (ISO):', datosAjustados.fechaEjecucion);
      }
    }
    
    // Normalizar la dirección si está presente
    if (datosAjustados.direccion) {
      datosAjustados.direccion = normalizeAddress(datosAjustados.direccion);
    }
    if (typeof datosAjustados.direccionExtra === 'string') {
      datosAjustados.direccionExtra = datosAjustados.direccionExtra.trim();
    }
    if (typeof datosAjustados.entreCalles === 'string') {
      datosAjustados.entreCalles = datosAjustados.entreCalles.trim();
    }
    if (datosAjustados.especialidad === '' || datosAjustados.especialidad == null) {
      datosAjustados.especialidad = null;
    }
    if (datosAjustados.proveedor === '' || datosAjustados.proveedor == null) {
      datosAjustados.proveedor = null;
    }
    if (typeof datosAjustados.vip !== 'boolean') {
      datosAjustados.vip = Boolean(datosAjustados.vip);
    }

    // Ubicación: SOLO coords del autocomplete (opcional).
    // No geocodificar texto libre al crear: puede ser impreciso y romper mapa/recomendaciones.
    const incomingMap = datosAjustados.ubicacionMapa;
    const incomingDir = datosAjustados.ubicacionDireccion;
    if (
      incomingDir &&
      typeof incomingDir.lat === 'number' &&
      typeof incomingDir.lng === 'number'
    ) {
      datosAjustados.ubicacionDireccion = {
        lat: incomingDir.lat,
        lng: incomingDir.lng,
        actualizadoAt: new Date(),
      };
    }
    if (
      incomingMap &&
      typeof incomingMap.lat === 'number' &&
      typeof incomingMap.lng === 'number'
    ) {
      datosAjustados.ubicacionMapa = {
        lat: incomingMap.lat,
        lng: incomingMap.lng,
        fuente: incomingMap.fuente || 'direccion',
        actualizadoAt: new Date(),
      };
      if ((incomingMap.fuente || 'direccion') === 'direccion' && !datosAjustados.ubicacionDireccion) {
        datosAjustados.ubicacionDireccion = {
          lat: incomingMap.lat,
          lng: incomingMap.lng,
          actualizadoAt: new Date(),
        };
      }
    }
    
    const tarea = new Tarea({
      ...datosAjustados,
      creadoPor: req.user._id,
      fechaCreacion: new Date(),
      fechaModificacion: new Date(),
    });
    await tarea.save();

    registrarActividad({
      req,
      modulo: 'tarea',
      accion: 'crear',
      entidadId: tarea._id,
      entidadLabel: `${tarea.numero || ''} · ${tarea.titulo}`.trim(),
      resumen: `Creó la tarea "${tarea.titulo}"${tarea.numeroExpediente ? ` (Exp. ${tarea.numeroExpediente})` : ''}`,
    });

    // Enviar notificación push a los técnicos asignados (no bloqueante, 1 sola query $in)
    if (req.body.tecnicos && req.body.tecnicos.length > 0) {
      notifyAssignedTecnicos(tarea, {
        title: 'Nueva Tarea Asignada',
        body: `Se te ha asignado la tarea: ${req.body.titulo}`,
        url: `/tasks/${tarea._id}`,
      });
    }

    res.status(201).json({
      success: true,
      data: sanitizeTareasProveedor(tarea, req.user),
      message: 'Tarea creada',
    });
  } catch (err) {
    const msg = err?.message || 'Error al crear tarea';
    // CastError de ObjectId (técnico / especialidad / proveedor)
    if (err?.name === 'CastError') {
      return res.status(400).json({
        message: `Dato inválido en ${err.path || 'campo'}: revisá técnicos, especialidad o proveedor`,
        error: msg,
      });
    }
    if (err?.name === 'ValidationError') {
      const details = Object.values(err.errors || {})
        .map((e) => e.message)
        .join(' · ');
      return res.status(400).json({ message: details || msg, error: msg });
    }
    res.status(500).json({ message: `Error al crear tarea: ${msg}`, error: msg });
  }
};

/**
 * @swagger
 * /tareas/{id}:
 *   get:
 *     summary: Obtener una tarea por ID
 *     tags: [Tareas]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: ID de la tarea
 *     responses:
 *       200:
 *         description: Tarea encontrada
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Tarea'
 *       404:
 *         description: Tarea no encontrada
 *   put:
 *     summary: Actualizar una tarea
 *     tags: [Tareas]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: ID de la tarea
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               titulo:
 *                 type: string
 *               descripcion:
 *                 type: string
 *               estado:
 *                 type: string
 *                 enum: [pendiente, en_progreso, completada, cancelada]
 *     responses:
 *       200:
 *         description: Tarea actualizada
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Tarea'
 *       404:
 *         description: Tarea no encontrada
 */

/** Campos de listado (sin materiales / mensaje WhatsApp / blobs pesados). */
const TAREA_LIST_SELECT =
  'numero titulo descripcion estado tecnicos fechaCreacion fechaModificacion fechaEjecucion franja_horaria creadoPor cliente cuentaCliente fechaCompletado numeroTitular direccion direccionExtra entreCalles especialidad proveedor vip ubicacionMapa ubicacionDireccion origen tipoResolucion informeSeguro.estadoAprobacion';

const TAREA_LIST_DEFAULT_LIMIT = 500;
const TAREA_LIST_MAX_LIMIT = 1000;

/** Ventana operativa: semana anterior + actual + siguiente (lun–dom), YYYY-MM-DD. */
function getOpsWindowYmd(now = new Date()) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const dayOfWeek = today.getDay();
  const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const mondayThis = new Date(today);
  mondayThis.setDate(today.getDate() + diffToMon);
  const mondayPrev = new Date(mondayThis);
  mondayPrev.setDate(mondayThis.getDate() - 7);
  const sundayNext = new Date(mondayThis);
  sundayNext.setDate(mondayThis.getDate() + 13);
  const ymd = (d) =>
    [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    ].join('-');
  return { fechaDesde: ymd(mondayPrev), fechaHasta: ymd(sundayNext) };
}

function parseListLimit(limit) {
  const n = limit != null && limit !== '' ? parseInt(limit, 10) : TAREA_LIST_DEFAULT_LIMIT;
  if (!Number.isFinite(n) || n <= 0) return TAREA_LIST_DEFAULT_LIMIT;
  return Math.min(n, TAREA_LIST_MAX_LIMIT);
}

// Listar tareas con filtros (usuario, estado, fecha, cliente, q)
exports.getTareas = async (req, res) => {
  try {
    const {
      usuario,
      estado,
      fechaDesde,
      fechaHasta,
      cliente,
      useCreatedAt,
      numero,
      q,
      limit,
      page,
      ventana,
      periodoDesde,
      periodoHasta,
    } = req.query;
    const filtro = {};
    // Período de Análisis: trae apenas más que lo pedido; el recorte exacto lo hace el frontend.
    const periodo = buildPeriodoTareaFilter(periodoDesde, periodoHasta);
    if (periodo) filtro.$and = [periodo];

    // No admin: solo tareas propias (asignadas). Impide IDOR vía ?usuario=
    const adminFilterByTech = isPrivilegedAdmin(req.user) && Boolean(usuario);
    if (!isPrivilegedAdmin(req.user)) {
      filtro.tecnicos = req.user._id;
    } else if (usuario) {
      filtro.tecnicos = usuario;
    }

    if (estado) filtro.estado = estado;
    if (cliente) filtro.cliente = { $regex: cliente, $options: 'i' };
    if (numero) filtro.numero = { $regex: String(numero).trim(), $options: 'i' };

    const search = String(q || '').trim();
    const searching = search.length >= 2;
    if (searching) {
      const rx = { $regex: search, $options: 'i' };
      filtro.$or = [
        { numero: rx },
        { titulo: rx },
        { cliente: rx },
        { direccion: rx },
        { numeroTitular: rx },
      ];
    }

    // Ventana operativa (3 semanas) solo en navegación “rápida”.
    // Se omite con: búsqueda, fechas explícitas, filtro admin por técnico, o ventana=none (p. ej. Análisis).
    const skipOpsWindow =
      searching ||
      Boolean(periodo) ||
      Boolean(fechaDesde || fechaHasta) ||
      adminFilterByTech ||
      String(ventana || '') === 'none';

    if (!skipOpsWindow) {
      const ops = getOpsWindowYmd();
      filtro.fechaEjecucion = { $gte: ops.fechaDesde, $lte: ops.fechaHasta };
    } else if (!searching && (fechaDesde || fechaHasta)) {
      if (useCreatedAt === 'true') {
        const dateFilter = {};
        if (fechaDesde) dateFilter.$gte = new Date(fechaDesde);
        if (fechaHasta) {
          const hasta = new Date(fechaHasta);
          hasta.setDate(hasta.getDate() + 1);
          dateFilter.$lt = hasta;
        }
        filtro.fechaCreacion = dateFilter;
      } else {
        const dateFilter = {};
        if (fechaDesde) dateFilter.$gte = fechaDesde;
        if (fechaHasta) dateFilter.$lte = fechaHasta;
        if (Object.keys(dateFilter).length > 0) {
          filtro.fechaEjecucion = dateFilter;
        }
      }
    }

    const parsedLimit = parseListLimit(limit);
    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const skip = (parsedPage - 1) * parsedLimit;
    const canSeeProveedor = isPrivilegedAdmin(req.user);
    const listSelect = canSeeProveedor
      ? TAREA_LIST_SELECT
      : TAREA_LIST_SELECT
          .replace(' proveedor', '')
          .replace(' cuentaCliente', '')
          .replace(' tipoResolucion', '');

    const rawTareas = await Tarea.find(filtro)
      .select(listSelect)
      // Al recorrer varias páginas, el desempate por _id evita repetir o saltear tareas del mismo día.
      .sort(periodo || ventana === 'none' ? { fechaEjecucion: 1, _id: 1 } : { fechaEjecucion: 1 })
      .skip(skip)
      .limit(parsedLimit)
      .lean();

    // Hidratación en 1 sola consulta a Usuario + catálogos cacheados (reemplaza 5 populates encadenados)
    const userIdSet = new Set();
    for (const t of rawTareas) {
      if (Array.isArray(t.tecnicos)) {
        for (const id of t.tecnicos) {
          if (id) userIdSet.add(String(id));
        }
      }
      if (canSeeProveedor && t.creadoPor) {
        userIdSet.add(String(t.creadoPor));
      }
    }

    const userSelect = canSeeProveedor
      ? '_id nombre email telefono color especialidad porcentajeTecnico localidad'
      : '_id nombre color';

    const [usuariosDocs, espMap, provMap] = await Promise.all([
      userIdSet.size > 0
        ? Usuario.find({ _id: { $in: Array.from(userIdSet) } }).select(userSelect).lean()
        : Promise.resolve([]),
      getEspecialidadesMap(),
      canSeeProveedor ? getProveedoresMap() : Promise.resolve(null),
    ]);

    const userMap = new Map();
    for (const u of usuariosDocs) {
      if (canSeeProveedor && u.especialidad) {
        const espObj = espMap.get(String(u.especialidad));
        userMap.set(String(u._id), { ...u, especialidad: espObj || u.especialidad });
      } else {
        userMap.set(String(u._id), u);
      }
    }

    const tareas = rawTareas.map((t) => {
      const hydrated = { ...t };
      if (Array.isArray(t.tecnicos)) {
        hydrated.tecnicos = t.tecnicos
          .map((id) => userMap.get(String(id)))
          .filter(Boolean);
      }
      if (t.especialidad) {
        hydrated.especialidad = espMap.get(String(t.especialidad)) || t.especialidad;
      }
      if (canSeeProveedor) {
        if (t.creadoPor) {
          const creator = userMap.get(String(t.creadoPor));
          hydrated.creadoPor = creator
            ? { _id: creator._id, nombre: creator.nombre, email: creator.email }
            : t.creadoPor;
        }
        if (t.proveedor && provMap) {
          hydrated.proveedor = provMap.get(String(t.proveedor)) || t.proveedor;
        }
      }
      return hydrated;
    });

    res.json({
      success: true,
      data: sanitizeTareasProveedor(tareas, req.user),
      meta: {
        limit: parsedLimit,
        page: parsedPage,
        hasMore: tareas.length === parsedLimit,
      },
    });
  } catch (err) {
    console.error('Error completo al obtener tareas:', err);
    res.status(500).json({ message: 'Error al obtener tareas', error: err.message });
  }
};

/** KPIs globales (conteos) sin devolver filas — Dashboard. */
exports.getTareasResumen = async (req, res) => {
  try {
    const match = {};
    if (!isPrivilegedAdmin(req.user)) {
      match.tecnicos = req.user._id;
    } else if (req.query.usuario && mongoose.Types.ObjectId.isValid(String(req.query.usuario))) {
      match.tecnicos = new mongoose.Types.ObjectId(String(req.query.usuario));
    }

    const today = new Date();
    const ymd = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, '0'),
      String(today.getDate()).padStart(2, '0'),
    ].join('-');

    const [byEstado, hoy] = await Promise.all([
      Tarea.aggregate([
        { $match: match },
        { $group: { _id: '$estado', count: { $sum: 1 } } },
      ]),
      Tarea.countDocuments({ ...match, fechaEjecucion: ymd }),
    ]);

    const counts = {
      total: 0,
      pendiente: 0,
      'en progreso': 0,
      reprogramada: 0,
      completada: 0,
      cancelada: 0,
    };
    for (const row of byEstado) {
      const key = row._id || 'pendiente';
      counts[key] = row.count;
      counts.total += row.count;
    }

    res.json({ success: true, data: { ...counts, hoy } });
  } catch (err) {
    console.error('Error en getTareasResumen:', err);
    res.status(500).json({ message: 'Error al obtener resumen', error: err.message });
  }
};

/**
 * Helper compartido: busca 1 tarea con .lean() e hidrata especialidad/proveedor/tecnicos.especialidad
 * desde catalogCache en memoria (evita 4-5 populates encadenados contra MongoDB Atlas).
 */
async function findAndHydrateTarea(filter) {
  const [tareaRaw, espMap, provMap] = await Promise.all([
    Tarea.findOne(filter)
      .populate('tecnicos', 'nombre email telefono color especialidad porcentajeTecnico localidad')
      .populate('creadoPor', 'nombre email')
      .lean(),
    getEspecialidadesMap(),
    getProveedoresMap(),
  ]);
  if (!tareaRaw) return null;

  const tarea = { ...tareaRaw };
  if (Array.isArray(tarea.tecnicos)) {
    tarea.tecnicos = tarea.tecnicos.map((t) => {
      if (t && typeof t === 'object' && t.especialidad) {
        const esp = espMap.get(String(t.especialidad));
        return esp ? { ...t, especialidad: esp } : t;
      }
      return t;
    });
  }
  if (tarea.especialidad) {
    tarea.especialidad = espMap.get(String(tarea.especialidad)) || tarea.especialidad;
  }
  if (tarea.proveedor) {
    tarea.proveedor = provMap.get(String(tarea.proveedor)) || tarea.proveedor;
  }
  return tarea;
}

// Obtener tarea individual (optimizado con .lean() + catálogos en caché para reducir round-trips en Atlas)
exports.getTareaById = async (req, res) => {
  try {
    const [tareaRaw, espMap, provMap, liq] = await Promise.all([
      Tarea.findById(req.params.id)
        .populate('tecnicos', 'nombre email telefono color especialidad porcentajeTecnico localidad')
        .populate('creadoPor', 'nombre email')
        .lean(),
      getEspecialidadesMap(),
      getProveedoresMap(),
      TareaLiquidacion.findOne({ tarea: req.params.id }).select('cobertura excedente').lean(),
    ]);
    if (!tareaRaw) return res.status(404).json({ message: 'Tarea no encontrada' });

    const uid = String(req.user._id);
    const isAdmin = isPrivilegedAdmin(req.user);
    const isCreator =
      tareaRaw.creadoPor &&
      String(tareaRaw.creadoPor._id || tareaRaw.creadoPor) === uid;
    const isAssigned =
      Array.isArray(tareaRaw.tecnicos) &&
      tareaRaw.tecnicos.some((t) => t && String(t._id || t) === uid);

    if (!isAdmin && !isCreator && !isAssigned) {
      return res.status(403).json({ message: 'No autorizado' });
    }

    // Hidratar especialidad, proveedor y especialidad de cada técnico desde memoria (0 queries extra)
    const tarea = { ...tareaRaw };
    if (Array.isArray(tarea.tecnicos)) {
      tarea.tecnicos = tarea.tecnicos.map((t) => {
        if (t && typeof t === 'object' && t.especialidad) {
          const esp = espMap.get(String(t.especialidad));
          return esp ? { ...t, especialidad: esp } : t;
        }
        return t;
      });
    }
    if (tarea.especialidad) {
      tarea.especialidad = espMap.get(String(tarea.especialidad)) || tarea.especialidad;
    }
    if (tarea.proveedor) {
      tarea.proveedor = provMap.get(String(tarea.proveedor)) || tarea.proveedor;
    }

    const sanitized = sanitizeTareasProveedor(tarea, req.user);
    // Sincronizar cobertura/excedente desde TareaLiquidacion si aún no están en informeSeguro (tareas históricas)
    const inf = sanitized.informeSeguro || {};
    if (!inf.cobertura && !inf.excedente && liq && (liq.cobertura || liq.excedente)) {
      sanitized.informeSeguro = {
        ...inf,
        cobertura: Number(liq.cobertura || 0),
        excedente: Number(liq.excedente || 0),
      };
    }

    res.json({ success: true, data: sanitized });
  } catch (err) {
    res.status(500).json({ message: 'Error al obtener tarea', error: err.message });
  }
};

// Actualizar tarea (admin, creador o técnico asignado)
exports.updateTarea = async (req, res) => {
  const rawBody = req.body || {};
  const bodyHadOrigen = Object.prototype.hasOwnProperty.call(rawBody, 'origen');
  const body = sanitizeTareaBody(rawBody);
  const { error, value } = tareaSchema.validate(body, { abortEarly: false });
  if (error) {
    const details = error.details.map((d) => d.message).join(' · ');
    return res.status(400).json({ message: details, error: details });
  }
  try {
    const tarea = await Tarea.findById(req.params.id);
    if (!tarea) return res.status(404).json({ message: 'Tarea no encontrada' });

    const isAdmin = isPrivilegedAdmin(req.user);
    const isCreator = tarea.creadoPor && tarea.creadoPor.equals(req.user._id);
    const isAssigned = Array.isArray(tarea.tecnicos) && tarea.tecnicos.some((t) => t.equals(req.user._id));

    if (!isAdmin && !isCreator && !isAssigned) {
      return res.status(403).json({ message: 'No autorizado' });
    }

    if (!isAdmin && tarea.estado === 'completada') {
      return res.status(403).json({
        message: 'La tarea está completada; solo podés cargar o modificar el material real.',
      });
    }

    let datosActualizados = { ...value };
    // Joi aplica default origen=sistema; no pisar histórico si el front no lo mandó
    if (!bodyHadOrigen) delete datosActualizados.origen;

    // Técnico asignado: solo puede cambiar estado y ubicación en vivo
    if (!isAdmin && !isCreator && isAssigned) {
      datosActualizados = {
        numero: tarea.numero,
        titulo: tarea.titulo,
        descripcion: tarea.descripcion,
        estado: req.body.estado ?? tarea.estado,
        tecnicos: tarea.tecnicos.map((t) => t.toString()),
        fechaEjecucion: tarea.fechaEjecucion,
        franja_horaria: tarea.franja_horaria,
        cliente: tarea.cliente,
        numeroTitular: tarea.numeroTitular,
        direccion: tarea.direccion,
        direccionExtra: tarea.direccionExtra,
        entreCalles: tarea.entreCalles,
        especialidad: tarea.especialidad,
        proveedor: tarea.proveedor,
        origen: tarea.origen,
        ...(req.body.ubicacionMapa ? { ubicacionMapa: req.body.ubicacionMapa } : {}),
      };
    } else if (!isAdmin) {
      // Creador no-admin: no puede tocar proveedor, cuentaCliente ni tipoResolucion
      delete datosActualizados.proveedor;
      delete datosActualizados.cuentaCliente;
      delete datosActualizados.tipoResolucion;
    }

    if (datosActualizados.direccion) {
      datosActualizados.direccion = normalizeAddress(datosActualizados.direccion);
    }
    if (typeof datosActualizados.direccionExtra === 'string') {
      datosActualizados.direccionExtra = datosActualizados.direccionExtra.trim();
    }
    if (typeof datosActualizados.entreCalles === 'string') {
      datosActualizados.entreCalles = datosActualizados.entreCalles.trim();
    }
    if (
      Object.prototype.hasOwnProperty.call(datosActualizados, 'especialidad') &&
      (datosActualizados.especialidad === '' || datosActualizados.especialidad == null)
    ) {
      datosActualizados.especialidad = null;
    }
    if (
      Object.prototype.hasOwnProperty.call(datosActualizados, 'proveedor') &&
      (datosActualizados.proveedor === '' || datosActualizados.proveedor == null)
    ) {
      datosActualizados.proveedor = null;
    }

    // Coords fijas de dirección (autocomplete opcional) — independientes del pin en vivo
    if (
      datosActualizados.ubicacionDireccion &&
      typeof datosActualizados.ubicacionDireccion.lat === 'number' &&
      typeof datosActualizados.ubicacionDireccion.lng === 'number'
    ) {
      datosActualizados.ubicacionDireccion = {
        lat: datosActualizados.ubicacionDireccion.lat,
        lng: datosActualizados.ubicacionDireccion.lng,
        actualizadoAt: new Date(),
      };
    } else if (
      Object.prototype.hasOwnProperty.call(datosActualizados, 'ubicacionDireccion') &&
      datosActualizados.ubicacionDireccion == null
    ) {
      datosActualizados.ubicacionDireccion = null;
    }

    // Si el front mandó coords del autocomplete, persistirlas
    if (
      datosActualizados.ubicacionMapa &&
      typeof datosActualizados.ubicacionMapa.lat === 'number' &&
      typeof datosActualizados.ubicacionMapa.lng === 'number'
    ) {
      const fuente = datosActualizados.ubicacionMapa.fuente || 'direccion';
      datosActualizados.ubicacionMapa = {
        lat: datosActualizados.ubicacionMapa.lat,
        lng: datosActualizados.ubicacionMapa.lng,
        fuente,
        actualizadoAt: new Date(),
      };
      if (fuente === 'direccion') {
        datosActualizados.ubicacionDireccion = {
          lat: datosActualizados.ubicacionMapa.lat,
          lng: datosActualizados.ubicacionMapa.lng,
          actualizadoAt: new Date(),
        };
      }
    } else if (
      Object.prototype.hasOwnProperty.call(datosActualizados, 'direccion') &&
      String(datosActualizados.direccion || '').trim() === ''
    ) {
      // Dirección vaciada: limpiar coords stale de dirección (no tocar GPS si no venía)
      if (!tarea.ubicacionMapa || tarea.ubicacionMapa.fuente === 'direccion' || !tarea.ubicacionMapa.fuente) {
        datosActualizados.ubicacionMapa = null;
      }
      datosActualizados.ubicacionDireccion = null;
    } else if (
      Object.prototype.hasOwnProperty.call(datosActualizados, 'direccion') &&
      datosActualizados.direccion !== tarea.direccion &&
      !(
        datosActualizados.ubicacionMapa &&
        typeof datosActualizados.ubicacionMapa.lat === 'number'
      ) &&
      !(
        datosActualizados.ubicacionDireccion &&
        typeof datosActualizados.ubicacionDireccion.lat === 'number'
      )
    ) {
      // Dirección cambió sin sugerencia confirmada: no inventar coords (pueden ser imprecisas).
      // Limpiar solo el pin de dirección; conservar GPS/técnico en vivo.
      datosActualizados.ubicacionDireccion = null;
      if (!tarea.ubicacionMapa || tarea.ubicacionMapa.fuente === 'direccion' || !tarea.ubicacionMapa.fuente) {
        datosActualizados.ubicacionMapa = null;
      }
    }

    const fechaAnterior = tarea.fechaEjecucion || '';
    const fechaNueva = Object.prototype.hasOwnProperty.call(datosActualizados, 'fechaEjecucion')
      ? String(datosActualizados.fechaEjecucion || '')
      : fechaAnterior;
    const fechaCambio = fechaNueva !== fechaAnterior;
    const creadaEn = tarea.fechaCreacion || tarea.createdAt;
    const horasDesdeCreacion = creadaEn
      ? (Date.now() - new Date(creadaEn).getTime()) / (60 * 60 * 1000)
      : 0;
    const estadoPedido = datosActualizados.estado || tarea.estado;
    const estadoCambiadoAMano = Boolean(datosActualizados.estado) && datosActualizados.estado !== tarea.estado;
    // Corrección dentro de las 2 horas posteriores a la creación: no marca reprogramada.
    if (
      fechaCambio &&
      horasDesdeCreacion >= 2 &&
      !estadoCambiadoAMano &&
      tarea.estado !== 'completada' &&
      tarea.estado !== 'cancelada' &&
      estadoPedido !== 'completada' &&
      estadoPedido !== 'cancelada'
    ) {
      datosActualizados.estado = 'reprogramada';
    }

    const estadoAnterior = tarea.estado;
    const estadoNuevo = datosActualizados.estado || estadoAnterior;

    // Entrar a "en progreso": fijar ubicación en el mapa
    if (estadoNuevo === 'en progreso' && estadoAnterior !== 'en progreso') {
      const gps = datosActualizados.ubicacionMapa;
      if (gps && typeof gps.lat === 'number' && typeof gps.lng === 'number') {
        datosActualizados.ubicacionMapa = {
          lat: gps.lat,
          lng: gps.lng,
          fuente: gps.fuente || 'gps',
          actualizadoAt: new Date(),
        };
      } else {
        // Preferir coords confirmadas de la tarea; si no, base del técnico.
        // No geocodificar texto libre (puede ser impreciso).
        let coords = null;
        let fuente = 'direccion';
        const dirFixed =
          (datosActualizados.ubicacionDireccion &&
          typeof datosActualizados.ubicacionDireccion.lat === 'number'
            ? datosActualizados.ubicacionDireccion
            : null) ||
          (tarea.ubicacionDireccion &&
          typeof tarea.ubicacionDireccion.lat === 'number'
            ? tarea.ubicacionDireccion
            : null);
        if (dirFixed) {
          coords = { lat: dirFixed.lat, lng: dirFixed.lng };
          fuente = 'direccion';
        }
        if (!coords) {
          const tecnicoIds = (datosActualizados.tecnicos || tarea.tecnicos || []).map((t) =>
            typeof t === 'string' ? t : t.toString()
          );
          if (tecnicoIds.length > 0) {
            const tecnico = await Usuario.findById(tecnicoIds[0]).select(
              'direccion localidad ubicacionBase'
            );
            if (tecnico?.ubicacionBase?.lat != null && tecnico?.ubicacionBase?.lng != null) {
              coords = { lat: tecnico.ubicacionBase.lat, lng: tecnico.ubicacionBase.lng };
              fuente = 'tecnico';
            }
          }
        }
        if (coords) {
          datosActualizados.ubicacionMapa = {
            lat: coords.lat,
            lng: coords.lng,
            fuente,
            actualizadoAt: new Date(),
          };
        } else {
          delete datosActualizados.ubicacionMapa;
        }
      }
    }

    // Salir de "en progreso": quitar pin GPS; restaurar solo coords confirmadas del autocomplete.
    // Sin ubicacionDireccion no inventamos punto (evita pins imprecisos en DayMap).
    if (estadoAnterior === 'en progreso' && estadoNuevo !== 'en progreso') {
      const dirCoords =
        (datosActualizados.ubicacionDireccion &&
        typeof datosActualizados.ubicacionDireccion.lat === 'number' &&
        typeof datosActualizados.ubicacionDireccion.lng === 'number'
          ? datosActualizados.ubicacionDireccion
          : null) ||
        (tarea.ubicacionDireccion &&
        typeof tarea.ubicacionDireccion.lat === 'number' &&
        typeof tarea.ubicacionDireccion.lng === 'number'
          ? tarea.ubicacionDireccion
          : null);
      if (dirCoords) {
        datosActualizados.ubicacionMapa = {
          lat: dirCoords.lat,
          lng: dirCoords.lng,
          fuente: 'direccion',
          actualizadoAt: new Date(),
        };
      } else {
        datosActualizados.ubicacionMapa = null;
      }
    }

    // Completada: registrar fechaCompletado solo si aún no existe (no pisa históricos)
    if (estadoNuevo === 'completada' && estadoAnterior !== 'completada') {
      if (!tarea.fechaCompletado && !datosActualizados.fechaCompletado) {
        datosActualizados.fechaCompletado = new Date();
      }
    }

    const tecnicosPrevios = Array.isArray(tarea.tecnicos) ? [...tarea.tecnicos] : [];
    Object.assign(tarea, datosActualizados, { fechaModificacion: new Date() });
    if (datosActualizados.ubicacionMapa === null) {
      tarea.ubicacionMapa = undefined;
      tarea.markModified('ubicacionMapa');
    }
    if (datosActualizados.ubicacionDireccion === null) {
      tarea.ubicacionDireccion = undefined;
      tarea.markModified('ubicacionDireccion');
    }
    await tarea.save();

    if (estadoNuevo === 'cancelada' && estadoAnterior !== 'cancelada') {
      const exp = tarea.numeroExpediente ? ` (Exp. ${tarea.numeroExpediente})` : '';
      const dir = tarea.direccion ? ` · ${tarea.direccion}` : '';
      notifyAssignedTecnicos(
        tarea,
        {
          title: 'Servicio cancelado',
          body: `Se canceló la tarea: ${tarea.titulo}${exp}${dir}.`,
          tag: `tarea-cancelada-${tarea._id}`,
          url: `/tasks/${tarea._id}`,
        },
        tecnicosPrevios
      );
      crearAvisoSistema({
        titulo: `Servicio cancelado · ${tarea.titulo}`,
        mensaje: `Se canceló la tarea "${tarea.titulo}"${exp}${dir}.`,
        tipo: 'tarea_cancelada',
        prioridad: 'alta',
        audiencia: 'usuario',
        destinatarios: [...(tarea.tecnicos || []), ...tecnicosPrevios],
        tareaId: tarea._id,
        url: `/tasks/${tarea._id}`,
        creadoPor: req.user._id,
      });
    }

    const cambiosTarea = [];
    if (estadoNuevo !== estadoAnterior) {
      cambiosTarea.push({ campo: 'estado', antes: estadoAnterior, despues: estadoNuevo });
    }
    if (fechaCambio) {
      cambiosTarea.push({ campo: 'fechaEjecucion', antes: fechaAnterior || null, despues: fechaNueva || null });
    }
    const prevIds = tecnicosPrevios.map((t) => String(t?._id || t)).sort().join(',');
    const nextIds = (tarea.tecnicos || []).map((t) => String(t?._id || t)).sort().join(',');
    if (prevIds !== nextIds) {
      cambiosTarea.push({ campo: 'tecnicos', antes: tecnicosPrevios.length, despues: (tarea.tecnicos || []).length });
    }
    const canceladaAhora = estadoNuevo === 'cancelada' && estadoAnterior !== 'cancelada';
    const reprogramadaAhora = estadoNuevo === 'reprogramada' && (estadoAnterior !== 'reprogramada' || fechaCambio);
    registrarActividad({
      req,
      modulo: 'tarea',
      accion: canceladaAhora
        ? 'cancelar'
        : reprogramadaAhora
        ? 'reprogramar'
        : estadoNuevo !== estadoAnterior
        ? 'cambio_estado'
        : prevIds !== nextIds
        ? 'asignar_tecnico'
        : 'editar',
      sensible: canceladaAhora || reprogramadaAhora,
      entidadId: tarea._id,
      entidadLabel: `${tarea.numero || ''} · ${tarea.titulo}`.trim(),
      resumen: canceladaAhora
        ? `Canceló la tarea "${tarea.titulo}"`
        : reprogramadaAhora
        ? `Reprogramó "${tarea.titulo}" de ${fechaAnterior || 'sin fecha'} a ${fechaNueva || 'sin fecha'}`
        : estadoNuevo !== estadoAnterior
        ? `Cambió estado de "${estadoAnterior}" → "${estadoNuevo}" en "${tarea.titulo}"`
        : fechaCambio
        ? `Cambió la fecha de "${tarea.titulo}" de ${fechaAnterior || 'sin fecha'} a ${fechaNueva || 'sin fecha'}`
        : prevIds !== nextIds
        ? `Actualizó técnicos asignados en "${tarea.titulo}"`
        : `Editó la tarea "${tarea.titulo}"`,
      cambios: cambiosTarea,
    });

    const populated = await findAndHydrateTarea({ _id: tarea._id });

    res.json({
      success: true,
      data: sanitizeTareasProveedor(populated, req.user),
      message: 'Tarea actualizada',
    });
  } catch (err) {
    const msg = err?.message || 'Error al actualizar tarea';
    if (err?.name === 'CastError') {
      return res.status(400).json({
        message: `Dato inválido en ${err.path || 'campo'}: revisá técnicos, especialidad o proveedor`,
        error: msg,
      });
    }
    if (err?.name === 'ValidationError') {
      const details = Object.values(err.errors || {})
        .map((e) => e.message)
        .join(' · ');
      return res.status(400).json({ message: details || msg, error: msg });
    }
    res.status(500).json({ message: `Error al actualizar tarea: ${msg}`, error: msg });
  }
};

// Tareas en progreso con ubicación para el mapa en vivo (solo admin)
exports.getMapaVivo = async (req, res) => {
  try {
    if (!isPrivilegedAdmin(req.user)) {
      return res.status(403).json({ success: false, message: 'Solo administradores' });
    }

    const tareas = await Tarea.find({
      estado: 'en progreso',
      'ubicacionMapa.lat': { $exists: true, $ne: null },
      'ubicacionMapa.lng': { $exists: true, $ne: null },
    })
      .select('numero titulo estado cliente direccion franja_horaria fechaEjecucion ubicacionMapa tecnicos')
      .populate('tecnicos', 'nombre telefono direccion color')
      .sort({ 'ubicacionMapa.actualizadoAt': -1 })
      .lean();

    res.json({ success: true, data: tareas });
  } catch (err) {
    console.error('Error en mapa vivo:', err);
    res.status(500).json({ success: false, message: 'Error al obtener mapa en vivo', error: err.message });
  }
};

const franjaStartMinutes = (franja) => {
  if (!franja || typeof franja !== 'string') return 24 * 60 + 1;
  const m = franja.trim().match(/(\d{1,2}):(\d{2})\s*[-–—]/);
  if (!m) return 24 * 60 + 1;
  return Number(m[1]) * 60 + Number(m[2]);
};

/**
 * Buscar tarea por número exacto (recomendación / operación).
 */
exports.getTareaByNumero = async (req, res) => {
  try {
    const numero = String(req.params.numero || '').trim();
    if (!numero) {
      return res.status(400).json({ success: false, message: 'Número requerido' });
    }

    const tarea = await findAndHydrateTarea({ numero });

    if (!tarea) {
      return res.status(404).json({ success: false, message: 'Tarea no encontrada' });
    }

    const isAdmin = isPrivilegedAdmin(req.user);
    const isCreator =
      tarea.creadoPor &&
      (tarea.creadoPor._id
        ? tarea.creadoPor._id.equals(req.user._id)
        : tarea.creadoPor.equals?.(req.user._id));
    const isAssigned =
      Array.isArray(tarea.tecnicos) &&
      tarea.tecnicos.some((t) => {
        const id = t && t._id ? t._id : t;
        return id && id.equals?.(req.user._id);
      });

    if (!isAdmin && !isCreator && !isAssigned) {
      return res.status(403).json({ success: false, message: 'No autorizado' });
    }

    res.json({ success: true, data: sanitizeTareasProveedor(tarea, req.user) });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: 'Error al buscar tarea',
      error: err.message,
    });
  }
};

/**
 * Recomendación de técnico.
 * Body/query: direccion, fecha, horaInicio, horaFin (HH:mm), especialidadId opcional,
 * excludeTareaId opcional, lat/lng opcionales.
 */
exports.recomendarTecnicos = async (req, res) => {
  try {
    if (!isPrivilegedAdmin(req.user)) {
      return res.status(403).json({ success: false, message: 'Solo administradores' });
    }

    const src = { ...req.query, ...req.body };
    const direccion = String(src.direccion || '').trim();
    const fechaRaw = String(src.fecha || '').trim();
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(fechaRaw)
      ? fechaRaw
      : new Date().toISOString().slice(0, 10);
    const horaInicio = String(src.horaInicio || '').trim();
    const horaFin = String(src.horaFin || '').trim();
    const priorizarCercania =
      src.priorizarCercania === true ||
      src.priorizarCercania === 'true' ||
      src.priorizarCercania === '1';
    const especialidadId = String(src.especialidadId || src.especialidad || '').trim();
    const excludeTareaId = String(src.excludeTareaId || '').trim();

    const proposedStart = parseHmToMinutes(horaInicio);
    const proposedEndRaw = parseHmToMinutes(horaFin);
    if (proposedStart == null || proposedEndRaw == null) {
      return res.status(400).json({
        success: false,
        message: 'horaInicio y horaFin son obligatorias (HH:mm)',
      });
    }
    let proposedEnd = proposedEndRaw;
    if (proposedEnd <= proposedStart) proposedEnd += 24 * 60;

    // Solo coords explícitas (autocomplete). Nunca inventamos geocode de texto libre.
    let targetCoords = null;
    if (
      src.lat != null &&
      src.lng != null &&
      !Number.isNaN(Number(src.lat)) &&
      !Number.isNaN(Number(src.lng))
    ) {
      targetCoords = { lat: Number(src.lat), lng: Number(src.lng) };
    }

    if (!targetCoords) {
      return res.status(400).json({
        success: false,
        message:
          'Para recomendar necesitás elegir la dirección de la lista (punto confirmado). No inventamos coordenadas.',
      });
    }

    const tecnicoQuery = {
      rol: 'usuario',
      aprobado: true,
    };
    if (especialidadId && mongoose.Types.ObjectId.isValid(especialidadId)) {
      // Match especialidad legacy o cualquiera de especialidades[]
      tecnicoQuery.$or = [
        { especialidad: especialidadId },
        { especialidades: especialidadId },
      ];
    }

    const tecnicos = await Usuario.find(tecnicoQuery)
      .select('nombre telefono localidad direccion ubicacionBase color especialidad especialidades')
      .populate('especialidad', 'nombre')
      .populate('especialidades', 'nombre')
      .lean();

    const tareasDiaQuery = {
      fechaEjecucion: fecha,
      estado: { $ne: 'cancelada' },
      tecnicos: { $exists: true, $ne: [] },
    };
    if (excludeTareaId && mongoose.Types.ObjectId.isValid(excludeTareaId)) {
      tareasDiaQuery._id = { $ne: excludeTareaId };
    }

    const tareasDia = await Tarea.find(tareasDiaQuery)
      .select(
        'numero titulo estado direccion franja_horaria fechaEjecucion ubicacionMapa ubicacionDireccion tecnicos'
      )
      .lean();

    // Usar solo coords ya guardadas. Nunca geocodificar.
    for (const t of tareasDia) {
      const hasMap =
        t.ubicacionMapa &&
        typeof t.ubicacionMapa.lat === 'number' &&
        typeof t.ubicacionMapa.lng === 'number';
      if (hasMap) continue;
      if (
        t.ubicacionDireccion &&
        typeof t.ubicacionDireccion.lat === 'number' &&
        typeof t.ubicacionDireccion.lng === 'number'
      ) {
        t.ubicacionMapa = {
          lat: t.ubicacionDireccion.lat,
          lng: t.ubicacionDireccion.lng,
          fuente: 'direccion',
        };
      }
    }

    const tareasPorTecnico = new Map();
    for (const t of tareasDia) {
      const ids = Array.isArray(t.tecnicos) ? t.tecnicos : [];
      for (const raw of ids) {
        const tid = String(raw);
        if (!tareasPorTecnico.has(tid)) tareasPorTecnico.set(tid, []);
        tareasPorTecnico.get(tid).push(t);
      }
    }

    const { recomendaciones, omitidosSinCoords } = rankTecnicos({
      targetCoords,
      proposedStart,
      proposedEnd,
      tecnicos,
      tareasPorTecnico,
      priorizarCercania,
    });

    const tareasDiaConCoords = tareasDia.filter(
      (t) =>
        (t.ubicacionMapa &&
          typeof t.ubicacionMapa.lat === 'number' &&
          typeof t.ubicacionMapa.lng === 'number') ||
        (t.ubicacionDireccion &&
          typeof t.ubicacionDireccion.lat === 'number' &&
          typeof t.ubicacionDireccion.lng === 'number')
    ).length;

    res.json({
      success: true,
      data: {
        fecha,
        direccion: direccion || null,
        franja: { inicio: horaInicio, fin: horaFin },
        priorizarCercania,
        especialidadId: especialidadId || null,
        destino: targetCoords,
        recomendaciones,
        meta: {
          tecnicosEvaluados: tecnicos.length,
          tecnicosConCoords: recomendaciones.length,
          tecnicosOmitidosSinCoords: omitidosSinCoords,
          tareasDelDia: tareasDia.length,
          tareasDelDiaConCoords: tareasDiaConCoords,
          filtroEspecialidad: Boolean(especialidadId && mongoose.Types.ObjectId.isValid(especialidadId)),
        },
      },
    });
  } catch (err) {
    console.error('Error en recomendarTecnicos:', err);
    res.status(500).json({
      success: false,
      message: 'Error al recomendar técnicos',
      error: err.message,
    });
  }
};

/**
 * Mapa del día: tareas de una fecha (y opcional técnico).
 * Solo pinea las que ya tienen coords confirmadas; las demás se listan sin inventar punto.
 */
exports.getMapaDia = async (req, res) => {
  try {
    if (!isPrivilegedAdmin(req.user)) {
      return res.status(403).json({ success: false, message: 'Solo administradores' });
    }

    const fechaRaw = String(req.query.fecha || '').trim();
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(fechaRaw)
      ? fechaRaw
      : new Date().toISOString().slice(0, 10);
    const tecnicoId = String(req.query.tecnico || '').trim();
    const incluirCanceladas = String(req.query.incluirCanceladas || '') === '1';

    const filtro = { fechaEjecucion: fecha };
    if (!incluirCanceladas) {
      filtro.estado = { $ne: 'cancelada' };
    }
    if (tecnicoId) {
      filtro.tecnicos = tecnicoId;
    }

    const tareas = await Tarea.find(filtro)
      .select(
        'numero titulo estado cliente direccion franja_horaria fechaEjecucion ubicacionMapa ubicacionDireccion tecnicos'
      )
      .populate('tecnicos', 'nombre telefono direccion color localidad')
      .lean();

    // Solo coords ya confirmadas. Nunca geocodificar texto libre.
    let geocoded = 0;
    let sinCoords = 0;

    for (const tarea of tareas) {
      const hasCoords =
        tarea.ubicacionMapa &&
        typeof tarea.ubicacionMapa.lat === 'number' &&
        typeof tarea.ubicacionMapa.lng === 'number';

      if (hasCoords) continue;

      if (
        tarea.ubicacionDireccion &&
        typeof tarea.ubicacionDireccion.lat === 'number' &&
        typeof tarea.ubicacionDireccion.lng === 'number'
      ) {
        tarea.ubicacionMapa = {
          lat: tarea.ubicacionDireccion.lat,
          lng: tarea.ubicacionDireccion.lng,
          fuente: 'direccion',
        };
        geocoded += 1;
        continue;
      }
      sinCoords += 1;
    }

    tareas.sort((a, b) => {
      const fa = franjaStartMinutes(a.franja_horaria);
      const fb = franjaStartMinutes(b.franja_horaria);
      if (fa !== fb) return fa - fb;
      return String(a.numero || '').localeCompare(String(b.numero || ''));
    });

    res.json({
      success: true,
      data: {
        fecha,
        tareas,
        meta: {
          total: tareas.length,
          conCoords: tareas.length - sinCoords,
          sinCoords,
          geocoded,
        },
      },
    });
  } catch (err) {
    console.error('Error en mapa del día:', err);
    res.status(500).json({
      success: false,
      message: 'Error al obtener mapa del día',
      error: err.message,
    });
  }
};

// Eliminar tarea (solo creador o admin)
exports.deleteTarea = async (req, res) => {
  try {
    const tarea = await Tarea.findById(req.params.id);
    if (!tarea) return res.status(404).json({ message: 'Tarea no encontrada' });
    if (!isPrivilegedAdmin(req.user) && !tarea.creadoPor.equals(req.user._id)) {
      return res.status(403).json({ message: 'No autorizado' });
    }
    await tarea.deleteOne();
    registrarActividad({
      req,
      modulo: 'tarea',
      accion: 'eliminar',
      sensible: true,
      entidadId: tarea._id,
      entidadLabel: `${tarea.numero || ''} · ${tarea.titulo}`.trim(),
      resumen: `Eliminó la tarea "${tarea.titulo}"`,
    });
    res.json({ success: true, message: 'Tarea eliminada' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error al eliminar tarea', error: err.message });
  }
};

// Eliminar múltiples tareas (solo admin o creador de todas las tareas)
exports.deleteMultipleTareas = async (req, res) => {
  try {
    const { ids } = req.body;
    
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ 
        success: false, 
        message: 'Se requiere un array de IDs de tareas' 
      });
    }
    
    // Verificar que todas las tareas existan y el usuario tenga permisos
    const tareas = await Tarea.find({ _id: { $in: ids } });
    
    if (tareas.length !== ids.length) {
      return res.status(404).json({ 
        success: false, 
        message: 'Una o más tareas no fueron encontradas' 
      });
    }
    
    // Verificar permisos para cada tarea
    if (!isPrivilegedAdmin(req.user)) {
      const unauthorized = tareas.some(tarea => 
        !tarea.creadoPor.equals(req.user._id)
      );
      
      if (unauthorized) {
        return res.status(403).json({ 
          success: false, 
          message: 'No tienes autorización para eliminar una o más de estas tareas' 
        });
      }
    }
    
    // Eliminar las tareas
    const result = await Tarea.deleteMany({ _id: { $in: ids } });
    
    res.json({ 
      success: true, 
      message: `${result.deletedCount} tareas eliminadas correctamente`,
      deletedCount: result.deletedCount
    });
  } catch (err) {
    console.error('Error al eliminar múltiples tareas:', err);
    res.status(500).json({ 
      success: false, 
      message: 'Error al eliminar tareas', 
      error: err.message 
    });
  }
};

// Vista calendario (eventos por mes/semana)
exports.getTareasCalendario = async (req, res) => {
  try {
    console.log('Query params recibidos:', req.query);
    const { desde, hasta, usuario, tecnico, cliente, estado } = req.query;
    const filtro = {};
    
    // Filtro por fechas - ahora fechaEjecucion es un string en formato YYYY-MM-DD
    if (desde || hasta) {
      filtro.fechaEjecucion = {};
      if (desde) {
        try {
          // Extraer solo la parte YYYY-MM-DD
          const fechaDesdeStr = desde.split('T')[0];
          filtro.fechaEjecucion.$gte = fechaDesdeStr;
          console.log('Filtro desde (string):', fechaDesdeStr);
        } catch (error) {
          console.error('Error al procesar fecha desde:', error);
        }
      }
      if (hasta) {
        try {
          // Extraer solo la parte YYYY-MM-DD
          const fechaHastaStr = hasta.split('T')[0];
          filtro.fechaEjecucion.$lte = fechaHastaStr;
          console.log('Filtro hasta (string):', fechaHastaStr);
        } catch (error) {
          console.error('Error al procesar fecha hasta:', error);
        }
      }
    }
    
    // Filtro por usuario (si no es admin, solo ve sus tareas)
    if (!isPrivilegedAdmin(req.user)) {
      // Buscar tareas donde el usuario es técnico asignado
      filtro.$or = [
        { tecnicos: req.user._id },
        { creadoPor: req.user._id }
      ];
    } else if (usuario) {
      // Si es admin y especifica un usuario
      // Incluir tareas asignadas al usuario y tareas sin técnicos asignados
      filtro.$or = [
        { tecnicos: usuario },
        { tecnicos: { $size: 0 } },
        { tecnicos: { $exists: false } }
      ];
    }
    
    // Otros filtros opcionales
    if (tecnico) {
      // Si ya existe un $or, no sobrescribirlo
      if (!filtro.$or) {
        filtro.$or = [
          { tecnicos: tecnico },
          { tecnicos: { $size: 0 } },
          { tecnicos: { $exists: false } },
          { tecnicos: null }
        ];
      }
    } else {
      // Si no se especifica técnico, asegurarse de incluir tareas sin técnicos
      // Solo si no hay otro filtro $or ya aplicado (por ejemplo, por usuario)
      if (!filtro.$or) {
        filtro.$or = [
          { tecnicos: { $exists: true } }, // Tareas con técnicos (cualquiera)
          { tecnicos: { $size: 0 } },      // Tareas con array vacío de técnicos
          { tecnicos: { $exists: false } }, // Tareas sin campo técnicos
          { tecnicos: null }               // Tareas con técnicos null
        ];
      }
    }
    if (cliente) filtro.cliente = { $regex: cliente, $options: 'i' };
    if (estado) filtro.estado = estado;
    
    console.log('Filtro aplicado:', JSON.stringify(filtro));

    const canSeeProveedor = isPrivilegedAdmin(req.user);
    const calendarSelect = canSeeProveedor
      ? 'titulo estado fechaEjecucion fechaCompletado franja_horaria tecnicos creadoPor cliente cuentaCliente descripcion numero direccion direccionExtra entreCalles especialidad proveedor vip ubicacionMapa ubicacionDireccion numeroTitular origen tipoResolucion'
      : 'titulo estado fechaEjecucion fechaCompletado franja_horaria tecnicos creadoPor cliente descripcion numero direccion direccionExtra entreCalles especialidad vip ubicacionMapa ubicacionDireccion numeroTitular origen';

    const rawTareas = await Tarea.find(filtro)
      .select(calendarSelect)
      .sort({ fechaEjecucion: 1 })
      .lean();

    // Hidratar en 1 sola consulta a Usuario + catálogos cacheados (reemplaza 5 populates encadenados)
    const userIdSet = new Set();
    for (const t of rawTareas) {
      if (Array.isArray(t.tecnicos)) {
        for (const id of t.tecnicos) {
          if (id) userIdSet.add(String(id));
        }
      }
      if (t.creadoPor) userIdSet.add(String(t.creadoPor));
    }

    const [usuariosDocs, espMap, provMap] = await Promise.all([
      userIdSet.size > 0
        ? Usuario.find({ _id: { $in: Array.from(userIdSet) } })
            .select('_id nombre telefono color especialidad')
            .lean()
        : Promise.resolve([]),
      getEspecialidadesMap(),
      canSeeProveedor ? getProveedoresMap() : Promise.resolve(null),
    ]);

    const userMap = new Map();
    for (const u of usuariosDocs) {
      const espObj = u.especialidad ? espMap.get(String(u.especialidad)) : null;
      userMap.set(String(u._id), espObj ? { ...u, especialidad: espObj } : u);
    }

    const tareas = rawTareas.map((t) => {
      const hydrated = { ...t };
      if (Array.isArray(t.tecnicos)) {
        hydrated.tecnicos = t.tecnicos.map((id) => userMap.get(String(id))).filter(Boolean);
      }
      if (t.especialidad) {
        hydrated.especialidad = espMap.get(String(t.especialidad)) || t.especialidad;
      }
      if (t.creadoPor) {
        const creator = userMap.get(String(t.creadoPor));
        hydrated.creadoPor = creator ? { _id: creator._id, nombre: creator.nombre } : t.creadoPor;
      }
      if (canSeeProveedor && t.proveedor && provMap) {
        hydrated.proveedor = provMap.get(String(t.proveedor)) || t.proveedor;
      }
      return hydrated;
    });

    // Devolver tareas completas para el calendario
    res.json({ success: true, data: sanitizeTareasProveedor(tareas, req.user) });
  } catch (err) {
    console.error('Error en calendario:', err);
    res.status(500).json({ success: false, message: 'Error en vista calendario', error: err.message });
  }
};

// Helper: verifica si el usuario es admin/super_admin o técnico asignado a la tarea
function canAccessTareaInforme(tarea, user) {
  if (!tarea || !user) return false;
  if (isPrivilegedAdmin(user)) return true;
  if (!Array.isArray(tarea.tecnicos)) return false;
  return tarea.tecnicos.some((t) => {
    const id = t && t._id ? t._id : t;
    return id && String(id) === String(user._id);
  });
}

// Actualizar informe de evidencia y presupuesto (técnico asignado o admin/super_admin)
// Solo admin/super_admin puede modificar tipoResolucion ('', 'por_seguro', 'visita')
exports.updateInformeSeguro = async (req, res) => {
  try {
    const tarea = await Tarea.findById(req.params.id);
    if (!tarea) return res.status(404).json({ message: 'Tarea no encontrada' });

    if (!canAccessTareaInforme(tarea, req.user)) {
      return res.status(403).json({ message: 'No autorizado' });
    }

    const isAdmin = isPrivilegedAdmin(req.user);
    const {
      descripcionTrabajo,
      manoObra,
      materiales,
      presupuesto,
      materialReal,
      enviarAAprobacion,
      observacionesSeguro,
      tipoResolucion,
      estadoAprobacion,
    } = req.body || {};

    if (!isAdmin && tarea.estado === 'completada') {
      const intentaOtrosCampos =
        descripcionTrabajo !== undefined ||
        manoObra !== undefined ||
        materiales !== undefined ||
        presupuesto !== undefined ||
        observacionesSeguro !== undefined ||
        tipoResolucion !== undefined ||
        estadoAprobacion !== undefined ||
        enviarAAprobacion !== undefined;
      if (intentaOtrosCampos) {
        return res.status(403).json({
          message: 'La tarea está completada; solo podés cargar o modificar el material real.',
        });
      }
    }

    if (!tarea.informeSeguro) {
      tarea.informeSeguro = {
        descripcionTrabajo: '',
        manoObra: 0,
        materiales: 0,
        presupuesto: 0,
        materialReal: 0,
        montoVisita: 0,
        estadoAprobacion: '',
        observacionesSeguro: '',
        fotos: [],
      };
    }

    const parseNonNeg = (raw, label) => {
      if (raw === '' || raw === null) return 0;
      const num = Number(raw);
      if (Number.isNaN(num) || num < 0) {
        const err = new Error(`${label} debe ser un número mayor o igual a 0`);
        err.statusCode = 400;
        throw err;
      }
      return num;
    };

    if (descripcionTrabajo !== undefined) {
      tarea.informeSeguro.descripcionTrabajo = String(descripcionTrabajo);
    }

    let liqSync = {};

    if (manoObra !== undefined) {
      const val = parseNonNeg(manoObra, 'La mano de obra');
      tarea.informeSeguro.manoObra = val;
      liqSync.manoObra = val;
    }

    if (materiales !== undefined) {
      const val = parseNonNeg(materiales, 'El monto de materiales');
      tarea.informeSeguro.materiales = val;
      liqSync.materiales = val;
    }

    if (manoObra !== undefined || materiales !== undefined) {
      tarea.informeSeguro.presupuesto =
        (tarea.informeSeguro.manoObra || 0) + (tarea.informeSeguro.materiales || 0);
    } else if (presupuesto !== undefined) {
      tarea.informeSeguro.presupuesto = parseNonNeg(presupuesto, 'El presupuesto');
    }

    if (materialReal !== undefined) {
      const val = parseNonNeg(materialReal, 'El material real');
      const tieneComprobante = Boolean(tarea.informeSeguro?.comprobanteMaterialReal?.filename);
      if (val > 0 && !tieneComprobante && !isAdmin) {
        return res.status(400).json({
          message: 'Debés adjuntar la factura o PDF del material real; sin comprobante el monto se desestima.',
        });
      }
      tarea.informeSeguro.materialReal = val;
      liqSync.materialReal = val;
    }

    // Cuando el técnico envía todo al seguro, pasa a "en_espera" (sin pisar si ya fue resuelta)
    if (enviarAAprobacion === true) {
      if (!tarea.informeSeguro.estadoAprobacion || tarea.informeSeguro.estadoAprobacion === 'en_espera') {
        tarea.informeSeguro.estadoAprobacion = 'en_espera';
      }
    }

    if (observacionesSeguro !== undefined && isAdmin) {
      tarea.informeSeguro.observacionesSeguro = String(observacionesSeguro);
    }

    if (estadoAprobacion !== undefined && isAdmin) {
      if (!['', 'en_espera', 'aceptado_seguro', 'visita'].includes(estadoAprobacion)) {
        return res.status(400).json({ message: 'Valor de estadoAprobacion inválido' });
      }
      tarea.informeSeguro.estadoAprobacion = estadoAprobacion;
    }

    if (tipoResolucion !== undefined && isAdmin) {
      if (!['', 'por_seguro', 'visita'].includes(tipoResolucion)) {
        return res.status(400).json({ message: 'Valor de tipoResolucion inválido' });
      }
      tarea.tipoResolucion = tipoResolucion;
    }

    tarea.informeSeguro.actualizadoAt = new Date();
    tarea.informeSeguro.actualizadoPor = req.user._id;
    tarea.fechaModificacion = new Date();

    await tarea.save();

    // Sincronizar MO, Materiales y/o Material Real con TareaLiquidacion (lógica del Excel)
    if (Object.keys(liqSync).length > 0) {
      let liq = await TareaLiquidacion.findOne({ tarea: tarea._id });
      if (!liq) liq = new TareaLiquidacion({ tarea: tarea._id });
      if (liqSync.manoObra !== undefined) liq.manoObra = liqSync.manoObra;
      if (liqSync.materiales !== undefined) liq.materiales = liqSync.materiales;
      if (liqSync.materialReal !== undefined) liq.materialReal = liqSync.materialReal;
      await liq.save();
    }

    const populated = await findAndHydrateTarea({ _id: tarea._id });

    res.json({
      success: true,
      message: 'Informe actualizado correctamente',
      data: sanitizeTareasProveedor(populated, req.user),
    });

    const soloMaterialReal =
      req.body &&
      req.body.materialReal !== undefined &&
      req.body.manoObra === undefined &&
      req.body.materiales === undefined &&
      req.body.descripcionTrabajo === undefined;
    registrarActividad({
      req,
      modulo: 'seguro',
      accion: soloMaterialReal ? 'cargar_material_real' : 'cargar_informe',
      entidadId: tarea._id,
      entidadLabel: `${tarea.numero || ''} · ${tarea.titulo}`.trim(),
      resumen: soloMaterialReal
        ? `Cargó material real ($${Number(tarea.informeSeguro?.materialReal || 0).toLocaleString('es-AR')}) en "${tarea.titulo}"`
        : `Cargó informe/presupuesto ($${Number(tarea.informeSeguro?.presupuesto || 0).toLocaleString('es-AR')}) en "${tarea.titulo}"`,
    });

    // Cuando un técnico carga su parte/presupuesto, generar aviso + push para admins/super_admin
    if (req.user?.rol === 'usuario' && !soloMaterialReal) {
      const montoTotal = Number(tarea.informeSeguro?.presupuesto || 0).toLocaleString('es-AR');
      const moFmt = Number(tarea.informeSeguro?.manoObra || 0).toLocaleString('es-AR');
      const matFmt = Number(tarea.informeSeguro?.materiales || 0).toLocaleString('es-AR');
      crearAvisoSistema({
        titulo: `Presupuesto listo para seguro · ${tarea.titulo}`,
        mensaje: `${req.user.nombre || 'El técnico'} cargó su informe en "${tarea.titulo}" (MO: $${moFmt}, Mat: $${matFmt}, Total: $${montoTotal}). Listo para enviar al seguro.`,
        tipo: 'presupuesto_cargado',
        prioridad: 'alta',
        audiencia: 'admins',
        tareaId: tarea._id,
        url: `/tasks/${tarea._id}`,
        creadoPor: req.user._id,
        pushAdmins: true,
      });
    }
  } catch (err) {
    if (err.statusCode === 400) {
      return res.status(400).json({ message: err.message });
    }
    console.error('Error al actualizar informe de seguro:', err);
    res.status(500).json({ message: 'Error al actualizar informe', error: err.message });
  }
};

// Resolución del seguro (solo admin/super_admin): Aceptado por seguro (cobertura + excedente) o Visita (monto con % técnico/empresa)
exports.resolverSeguro = async (req, res) => {
  try {
    if (!isPrivilegedAdmin(req.user)) {
      return res.status(403).json({ message: 'Solo administradores pueden resolver el estado del seguro' });
    }

    const tarea = await Tarea.findById(req.params.id);
    if (!tarea) return res.status(404).json({ message: 'Tarea no encontrada' });

    const { decision, cobertura, excedente, montoVisita, manoObra, materiales } = req.body || {};
    if (!['aceptado_seguro', 'visita', 'en_espera'].includes(decision)) {
      return res.status(400).json({ message: 'Decisión inválida (usar aceptado_seguro, visita o en_espera)' });
    }

    if (!tarea.informeSeguro) {
      tarea.informeSeguro = {
        descripcionTrabajo: '',
        manoObra: 0,
        materiales: 0,
        presupuesto: 0,
        materialReal: 0,
        montoVisita: 0,
        estadoAprobacion: '',
        observacionesSeguro: '',
        fotos: [],
      };
    }

    const toNum = (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };

    let liq = await TareaLiquidacion.findOne({ tarea: tarea._id });
    if (!liq) liq = new TareaLiquidacion({ tarea: tarea._id });

    if (decision === 'aceptado_seguro') {
      const mo = manoObra !== undefined ? toNum(manoObra) : (tarea.informeSeguro.manoObra || liq.manoObra || 0);
      const mat = materiales !== undefined ? toNum(materiales) : (tarea.informeSeguro.materiales || liq.materiales || 0);
      const cob = toNum(cobertura);
      const exc = toNum(excedente);

      tarea.tipoResolucion = 'por_seguro';
      tarea.informeSeguro.estadoAprobacion = 'aceptado_seguro';
      tarea.informeSeguro.manoObra = mo;
      tarea.informeSeguro.materiales = mat;
      tarea.informeSeguro.presupuesto = mo + mat;
      tarea.informeSeguro.cobertura = cob;
      tarea.informeSeguro.excedente = exc;

      liq.manoObra = mo;
      liq.materiales = mat;
      liq.cobertura = cob;
      liq.excedente = exc;
      await liq.save();
    } else if (decision === 'visita') {
      const visita = toNum(montoVisita);
      if (visita <= 0) {
        return res.status(400).json({ message: 'Ingresá un monto de visita mayor a 0' });
      }
      tarea.tipoResolucion = 'visita';
      tarea.informeSeguro.estadoAprobacion = 'visita';
      tarea.informeSeguro.montoVisita = visita;
      tarea.informeSeguro.cobertura = visita;
      tarea.informeSeguro.excedente = 0;

      // Visita: se liquida como MO = visita, Mat = 0, Cob = visita, Exc = 0 (aplica % técnico y resto Futurgas, ej. 65% / 35%)
      liq.manoObra = visita;
      liq.materiales = 0;
      liq.cobertura = visita;
      liq.excedente = 0;
      liq.materialReal = 0;
      liq.boletasMateriales = 0;
      await liq.save();
    } else {
      tarea.tipoResolucion = '';
      tarea.informeSeguro.estadoAprobacion = 'en_espera';
    }

    tarea.informeSeguro.actualizadoAt = new Date();
    tarea.informeSeguro.actualizadoPor = req.user._id;
    tarea.fechaModificacion = new Date();
    await tarea.save();

    const expLabel = tarea.numeroExpediente ? ` (Exp. ${tarea.numeroExpediente})` : '';
    registrarActividad({
      req,
      modulo: 'seguro',
      accion: 'resolver_seguro',
      sensible: true,
      entidadId: tarea._id,
      entidadLabel: `${tarea.numero || ''} · ${tarea.titulo}`.trim(),
      resumen:
        decision === 'aceptado_seguro'
          ? `Aprobó por seguro "${tarea.titulo}"${expLabel} (Cob. $${Number(cobertura || 0).toLocaleString('es-AR')}, Exc. $${Number(excedente || 0).toLocaleString('es-AR')})`
          : decision === 'visita'
          ? `Resolvió como visita "${tarea.titulo}"${expLabel} ($${Number(montoVisita || 0).toLocaleString('es-AR')})`
          : `Devolvió a espera de aprobación "${tarea.titulo}"${expLabel}`,
    });
    if (decision === 'aceptado_seguro') {
      notifyAssignedTecnicos(tarea, {
        title: 'Presupuesto aprobado por el seguro',
        body: `${tarea.titulo}${expLabel} fue aprobado por el seguro. Recordá cargar el material real al finalizar.`,
        tag: `seguro-aprobado-${tarea._id}`,
        url: `/tasks/${tarea._id}`,
      });
      crearAvisoSistema({
        titulo: `Aprobado por el seguro · ${tarea.titulo}`,
        mensaje: `${tarea.titulo}${expLabel} fue aprobado por el seguro. Recordá cargar el material real al finalizar.`,
        tipo: 'seguro_aprobado',
        prioridad: 'alta',
        audiencia: 'usuario',
        destinatarios: tarea.tecnicos || [],
        tareaId: tarea._id,
        url: `/tasks/${tarea._id}`,
        creadoPor: req.user._id,
      });
    } else if (decision === 'visita') {
      notifyAssignedTecnicos(tarea, {
        title: 'Servicio resuelto como visita',
        body: `${tarea.titulo}${expLabel} pasó como visita.`,
        tag: `seguro-visita-${tarea._id}`,
        url: `/tasks/${tarea._id}`,
      });
      crearAvisoSistema({
        titulo: `Pasó como visita · ${tarea.titulo}`,
        mensaje: `${tarea.titulo}${expLabel} se resolvió como visita.`,
        tipo: 'seguro_visita',
        prioridad: 'normal',
        audiencia: 'usuario',
        destinatarios: tarea.tecnicos || [],
        tareaId: tarea._id,
        url: `/tasks/${tarea._id}`,
        creadoPor: req.user._id,
      });
    }

    const populated = await findAndHydrateTarea({ _id: tarea._id });

    const populatedLiq = await TareaLiquidacion.findById(liq._id).populate({
      path: 'tarea',
      populate: { path: 'tecnicos', select: 'nombre email porcentajeTecnico' },
    });

    res.json({
      success: true,
      message:
        decision === 'aceptado_seguro'
          ? 'Marcada como aceptada por el seguro y liquidación actualizada'
          : decision === 'visita'
          ? 'Resuelta como visita y liquidación actualizada'
          : 'Devuelta a espera de aprobación',
      data: populated,
      liquidacion: populatedLiq,
    });
  } catch (err) {
    console.error('Error al resolver estado del seguro:', err);
    res.status(500).json({ message: 'Error al resolver estado del seguro', error: err.message });
  }
};

// Subir fotos de evidencia al informe (técnico asignado o admin/super_admin)
exports.uploadInformeSeguroFotos = async (req, res) => {
  try {
    const tarea = await Tarea.findById(req.params.id);
    if (!tarea) return res.status(404).json({ message: 'Tarea no encontrada' });

    if (!canAccessTareaInforme(tarea, req.user)) {
      return res.status(403).json({ message: 'No autorizado' });
    }

    if (!isPrivilegedAdmin(req.user) && tarea.estado === 'completada') {
      return res.status(403).json({
        message: 'La tarea está completada; solo podés cargar o modificar el material real.',
      });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ message: 'No se recibieron fotos para subir' });
    }

    if (!tarea.informeSeguro) {
      tarea.informeSeguro = {
        descripcionTrabajo: '',
        presupuesto: 0,
        observacionesSeguro: '',
        fotos: [],
      };
    }

    // Optimizar imágenes en disco (resize máx 1600px + compresión + rotación EXIF)
    const nuevas = await Promise.all(
      req.files.map(async (f) => {
        const opt = await optimizeUploadedImage(f.path, f.mimetype);
        return {
          filename: f.filename,
          originalName: f.originalname || f.filename,
          path: f.path,
          mimetype: f.mimetype || 'image/jpeg',
          size: opt?.size ?? (f.size || 0),
          uploadedAt: new Date(),
          uploadedBy: req.user._id,
        };
      })
    );

    tarea.informeSeguro.fotos.push(...nuevas);
    tarea.informeSeguro.actualizadoAt = new Date();
    tarea.informeSeguro.actualizadoPor = req.user._id;
    tarea.fechaModificacion = new Date();

    await tarea.save();
    informePhotoAccessCache.invalidatePrefix(`${tarea._id}:`);

    const populated = await findAndHydrateTarea({ _id: tarea._id });

    res.json({
      success: true,
      message: `${nuevas.length} foto(s) subida(s) correctamente`,
      data: sanitizeTareasProveedor(populated, req.user),
    });
  } catch (err) {
    console.error('Error al subir fotos de evidencia:', err);
    res.status(500).json({ message: 'Error al subir fotos', error: err.message });
  }
};

// Servir una foto de evidencia autenticada (soporta ?thumb=1 para miniaturas livianas en móvil)
exports.getInformeSeguroFoto = async (req, res) => {
  try {
    const taskId = req.params.id;
    const cacheKey = `${taskId}:${req.user._id}:${req.user.rol}`;
    let cached = informePhotoAccessCache.get(cacheKey);
    if (!cached) {
      const tarea = await Tarea.findById(taskId)
        .select('tecnicos informeSeguro.fotos')
        .lean();
      if (!tarea) return res.status(404).json({ message: 'Tarea no encontrada' });

      if (!canAccessTareaInforme(tarea, req.user)) {
        return res.status(403).json({ message: 'No autorizado' });
      }
      cached = { fotos: tarea.informeSeguro?.fotos || [] };
      informePhotoAccessCache.set(cacheKey, cached);
    }

    const { filename } = req.params;
    const foto = (cached.fotos || []).find((f) => f.filename === filename);
    if (!foto || !foto.path) {
      return res.status(404).json({ message: 'Foto no encontrada' });
    }

    const abs = path.isAbsolute(foto.path) ? foto.path : path.resolve(foto.path);
    if (!fs.existsSync(abs)) {
      return res.status(404).json({ message: 'Archivo de foto no encontrado en el servidor' });
    }

    if (req.query.thumb === '1') {
      const { filePath, contentType } = await getOrCreateThumbnail(abs, { width: 420 });
      return sendCachedFile(res, filePath, { contentType });
    }

    return sendCachedFile(res, abs, { contentType: foto.mimetype || null });
  } catch (err) {
    console.error('Error al obtener foto de evidencia:', err);
    res.status(500).json({ message: 'Error al obtener foto', error: err.message });
  }
};

// Eliminar una foto de evidencia (técnico asignado o admin/super_admin)
exports.deleteInformeSeguroFoto = async (req, res) => {
  try {
    const tarea = await Tarea.findById(req.params.id);
    if (!tarea) return res.status(404).json({ message: 'Tarea no encontrada' });

    if (!canAccessTareaInforme(tarea, req.user)) {
      return res.status(403).json({ message: 'No autorizado' });
    }

    if (!isPrivilegedAdmin(req.user) && tarea.estado === 'completada') {
      return res.status(403).json({
        message: 'La tarea está completada; solo podés cargar o modificar el material real.',
      });
    }

    const { filename } = req.params;
    const fotos = tarea.informeSeguro?.fotos || [];
    const idx = fotos.findIndex((f) => f.filename === filename);
    if (idx === -1) {
      return res.status(404).json({ message: 'Foto no encontrada' });
    }

    const [removed] = fotos.splice(idx, 1);
    if (removed?.path) {
      const abs = path.isAbsolute(removed.path) ? removed.path : path.resolve(removed.path);
      deleteThumbnailsFor(abs);
      if (fs.existsSync(abs)) {
        fs.unlink(abs, (err) => {
          if (err) console.error('Error eliminando archivo de foto:', err);
        });
      }
    }

    tarea.informeSeguro.actualizadoAt = new Date();
    tarea.informeSeguro.actualizadoPor = req.user._id;
    tarea.fechaModificacion = new Date();
    await tarea.save();
    informePhotoAccessCache.invalidatePrefix(`${tarea._id}:`);

    const populated = await findAndHydrateTarea({ _id: tarea._id });

    res.json({
      success: true,
      message: 'Foto eliminada correctamente',
      data: sanitizeTareasProveedor(populated, req.user),
    });
  } catch (err) {
    console.error('Error al eliminar foto de evidencia:', err);
    res.status(500).json({ message: 'Error al eliminar foto', error: err.message });
  }
};

// Generar PDF con evidencia y presupuesto para enviar al seguro (solo admin/super_admin)
exports.exportInformeSeguroPdf = async (req, res) => {
  try {
    const tarea = await Tarea.findById(req.params.id)
      .populate('tecnicos', 'nombre')
      .populate('especialidad', 'nombre');

    if (!tarea) return res.status(404).json({ message: 'Tarea no encontrada' });

    const safeNum = String(tarea.numero || tarea._id).replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `informe_seguro_${safeNum}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

    generateInformeSeguroPdf(tarea, res);
  } catch (err) {
    console.error('Error al generar PDF para seguro:', err);
    if (!res.headersSent) {
      res.status(500).json({ message: 'Error al generar PDF para seguro', error: err.message });
    }
  }
};

// Subir factura o PDF del material real (técnico asignado o admin/super_admin)
exports.uploadComprobanteMaterialReal = async (req, res) => {
  try {
    const tarea = await Tarea.findById(req.params.id);
    if (!tarea) return res.status(404).json({ message: 'Tarea no encontrada' });

    if (!canAccessTareaInforme(tarea, req.user)) {
      return res.status(403).json({ message: 'No autorizado' });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'No se recibió ningún archivo (factura o PDF)' });
    }

    if (!tarea.informeSeguro) {
      tarea.informeSeguro = {
        descripcionTrabajo: '',
        manoObra: 0,
        materiales: 0,
        presupuesto: 0,
        cobertura: 0,
        excedente: 0,
        materialReal: 0,
        montoVisita: 0,
        estadoAprobacion: '',
        observacionesSeguro: '',
        fotos: [],
      };
    }

    // Eliminar comprobante anterior si existía
    const prevPath = tarea.informeSeguro.comprobanteMaterialReal?.path;
    if (prevPath) {
      const absPrev = path.isAbsolute(prevPath) ? prevPath : path.resolve(prevPath);
      if (fs.existsSync(absPrev)) {
        fs.unlink(absPrev, (err) => {
          if (err) console.error('Error eliminando comprobante anterior:', err);
        });
      }
    }

    const optComp = await optimizeUploadedImage(req.file.path, req.file.mimetype);
    tarea.informeSeguro.comprobanteMaterialReal = {
      filename: req.file.filename,
      originalName: req.file.originalname || req.file.filename,
      path: req.file.path,
      mimetype: req.file.mimetype || 'application/octet-stream',
      size: optComp?.size ?? (req.file.size || 0),
      uploadedAt: new Date(),
      uploadedBy: req.user._id,
    };
    tarea.informeSeguro.actualizadoAt = new Date();
    tarea.informeSeguro.actualizadoPor = req.user._id;
    tarea.fechaModificacion = new Date();
    await tarea.save();

    const populated = await findAndHydrateTarea({ _id: tarea._id });

    res.json({
      success: true,
      message: 'Comprobante de material real subido correctamente',
      data: sanitizeTareasProveedor(populated, req.user),
    });
  } catch (err) {
    console.error('Error al subir comprobante de material real:', err);
    res.status(500).json({ message: 'Error al subir comprobante', error: err.message });
  }
};

// Servir factura o PDF del material real autenticado
exports.getComprobanteMaterialReal = async (req, res) => {
  try {
    const tarea = await Tarea.findById(req.params.id)
      .select('tecnicos informeSeguro.comprobanteMaterialReal')
      .lean();
    if (!tarea) return res.status(404).json({ message: 'Tarea no encontrada' });

    if (!canAccessTareaInforme(tarea, req.user)) {
      return res.status(403).json({ message: 'No autorizado' });
    }

    const comp = tarea.informeSeguro?.comprobanteMaterialReal;
    if (!comp || !comp.path) {
      return res.status(404).json({ message: 'Comprobante no encontrado' });
    }

    const abs = path.isAbsolute(comp.path) ? comp.path : path.resolve(comp.path);
    if (!fs.existsSync(abs)) {
      return res.status(404).json({ message: 'Archivo de comprobante no encontrado en el servidor' });
    }

    if (req.query.thumb === '1' && String(comp.mimetype || '').startsWith('image/')) {
      const { filePath, contentType } = await getOrCreateThumbnail(abs, { width: 420 });
      return sendCachedFile(res, filePath, { contentType });
    }

    return sendCachedFile(res, abs, { contentType: comp.mimetype || null });
  } catch (err) {
    console.error('Error al obtener comprobante de material real:', err);
    res.status(500).json({ message: 'Error al obtener comprobante', error: err.message });
  }
};

// Eliminar factura/PDF del material real — desestima el monto de materialReal poniéndolo en 0
exports.deleteComprobanteMaterialReal = async (req, res) => {
  try {
    const tarea = await Tarea.findById(req.params.id);
    if (!tarea) return res.status(404).json({ message: 'Tarea no encontrada' });

    if (!canAccessTareaInforme(tarea, req.user)) {
      return res.status(403).json({ message: 'No autorizado' });
    }

    const comp = tarea.informeSeguro?.comprobanteMaterialReal;
    if (comp?.path) {
      const abs = path.isAbsolute(comp.path) ? comp.path : path.resolve(comp.path);
      if (fs.existsSync(abs)) {
        fs.unlink(abs, (err) => {
          if (err) console.error('Error eliminando archivo de comprobante:', err);
        });
      }
    }

    if (tarea.informeSeguro) {
      tarea.informeSeguro.comprobanteMaterialReal = {
        filename: '',
        originalName: '',
        path: '',
        mimetype: '',
        size: 0,
        uploadedAt: null,
        uploadedBy: null,
      };
      // Sin comprobante, el material real se desestima ($0)
      tarea.informeSeguro.materialReal = 0;
      tarea.informeSeguro.actualizadoAt = new Date();
      tarea.informeSeguro.actualizadoPor = req.user._id;
    }
    tarea.fechaModificacion = new Date();
    await tarea.save();

    const liq = await TareaLiquidacion.findOne({ tarea: tarea._id });
    if (liq) {
      liq.materialReal = 0;
      await liq.save();
    }

    const populated = await findAndHydrateTarea({ _id: tarea._id });

    res.json({
      success: true,
      message: 'Comprobante eliminado y material real desestimado ($0)',
      data: sanitizeTareasProveedor(populated, req.user),
    });
  } catch (err) {
    console.error('Error al eliminar comprobante de material real:', err);
    res.status(500).json({ message: 'Error al eliminar comprobante', error: err.message });
  }
};

/**
 * Historial breve de una tarea. Solo admin y super admin.
 */
exports.getTareaActividad = async (req, res) => {
  try {
    if (!isPrivilegedAdmin(req.user)) {
      return res.status(403).json({ message: 'Solo administradores' });
    }
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Tarea inválida' });
    }
    const tarea = await Tarea.findById(req.params.id).select('_id numero titulo').lean();
    if (!tarea) return res.status(404).json({ message: 'Tarea no encontrada' });

    const items = await ActividadLog.find({
      modulo: 'tarea',
      entidadId: String(tarea._id),
    })
      .sort({ createdAt: -1 })
      .limit(40)
      .select('actorNombre actorRol accion resumen sensible cambios createdAt')
      .lean();

    res.json({ success: true, data: items });
  } catch (err) {
    console.error('Error al obtener actividad de la tarea:', err);
    res.status(500).json({ message: 'Error al obtener la actividad', error: err.message });
  }
};
