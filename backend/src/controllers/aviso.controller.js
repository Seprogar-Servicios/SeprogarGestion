const mongoose = require('mongoose');
const Joi = require('joi');
const Aviso = require('../models/Aviso');
const { registrarActividad } = require('../utils/actividadLogger');
const Usuario = require('../models/User');
const Subscription = require('../models/Subscription');
const { sendNotification } = require('../utils/push');

const MS_POR_UNIDAD = {
  horas: 60 * 60 * 1000,
  dias: 24 * 60 * 60 * 1000,
};
const MAX_DURACION_DIAS = 365;

const avisoSchema = Joi.object({
  titulo: Joi.string().trim().min(1).max(140).required().messages({
    'string.empty': 'El título es obligatorio',
    'any.required': 'El título es obligatorio',
    'string.max': 'El título no puede superar 140 caracteres',
  }),
  mensaje: Joi.string().trim().min(1).max(1000).required().messages({
    'string.empty': 'El mensaje es obligatorio',
    'any.required': 'El mensaje es obligatorio',
    'string.max': 'El mensaje no puede superar 1000 caracteres',
  }),
  prioridad: Joi.string().valid('normal', 'alta', 'urgente').optional().default('normal'),
  duracionValor: Joi.number().integer().min(1).required().messages({
    'number.base': 'La duración debe ser un número',
    'number.integer': 'La duración debe ser un número entero',
    'number.min': 'La duración debe ser al menos 1',
    'any.required': 'La duración es obligatoria',
  }),
  duracionUnidad: Joi.string().valid('horas', 'dias').required().messages({
    'any.only': 'La unidad de duración debe ser horas o días',
    'any.required': 'La unidad de duración es obligatoria',
  }),
}).unknown(false);

/** Valida y devuelve el valor normalizado, o un mensaje de error. */
const validarAviso = (body) => {
  const { error, value } = avisoSchema.validate(body || {}, { abortEarly: true });
  if (error) return { error: error.details[0].message };
  const dias = (value.duracionValor * MS_POR_UNIDAD[value.duracionUnidad]) / MS_POR_UNIDAD.dias;
  if (dias > MAX_DURACION_DIAS) {
    return { error: `La duración máxima es ${MAX_DURACION_DIAS} días` };
  }
  return { value };
};

const calcularVenceAt = (valor, unidad, desde = new Date()) =>
  new Date(desde.getTime() + valor * MS_POR_UNIDAD[unidad]);

const isAdminUser = (user) => user?.rol === 'admin' || user?.rol === 'super_admin';

/** Filtro de visibilidad por rol: admins/super_admin ven todo; técnicos y adminConsorcio solo sus avisos. */
const buildVisibilityFilter = (user) => {
  const base = { venceAt: { $gt: new Date() } };
  if (isAdminUser(user)) return base;
  return { ...base, destinatarios: user._id };
};

/** Push a admins/super admins con suscripción (excepto quien crea el aviso). */
const notificarAdmins = async (aviso, creadorId) => {
  const admins = await Usuario.find({
    rol: { $in: ['admin', 'super_admin'] },
    aprobado: true,
    ...(creadorId ? { _id: { $ne: creadorId } } : {}),
  }).select('_id');
  if (admins.length === 0) return;

  const subscriptions = await Subscription.find({ user: { $in: admins.map((a) => a._id) } });
  const payload = {
    title: aviso.tipo === 'presupuesto_cargado' ? 'Presupuesto cargado por técnico' : 'Nuevo aviso',
    body: aviso.titulo,
    url: aviso.url || '/dashboard',
  };
  await Promise.allSettled(subscriptions.map((s) => sendNotification(s, payload)));
};

/**
 * Helper no bloqueante para crear avisos automáticos del sistema (presupuestos, resoluciones, cancelaciones).
 * Nunca lanza excepciones ni interrumpe el flujo principal.
 */
const crearAvisoSistema = ({
  titulo,
  mensaje,
  tipo = 'sistema',
  prioridad = 'normal',
  audiencia = 'admins',
  destinatarios = [],
  tareaId = null,
  url = '',
  creadoPor = null,
  diasDuracion = 7,
  pushAdmins = false,
}) => {
  try {
    const cleanDest = Array.from(
      new Set(
        (destinatarios || [])
          .map((d) => {
            if (!d) return null;
            if (typeof d === 'string') return d;
            if (typeof d.toHexString === 'function') return d.toHexString();
            if (d._id) return String(d._id);
            return String(d);
          })
          .filter(Boolean)
      )
    );
    const aviso = new Aviso({
      titulo: String(titulo || 'Aviso').slice(0, 140),
      mensaje: String(mensaje || '').slice(0, 1000),
      tipo,
      prioridad,
      audiencia,
      destinatarios: cleanDest,
      leidoPor: creadoPor ? [creadoPor] : [],
      tareaId: tareaId || null,
      url: url || '',
      duracionValor: diasDuracion,
      duracionUnidad: 'dias',
      venceAt: calcularVenceAt(diasDuracion, 'dias'),
      creadoPor: creadoPor || null,
    });
    aviso
      .save()
      .then((saved) => {
        if (pushAdmins) {
          notificarAdmins(saved, creadoPor).catch(() => undefined);
        }
      })
      .catch((err) => console.error('Error guardando aviso de sistema:', err?.message || err));
  } catch (err) {
    console.error('Error en crearAvisoSistema:', err?.message || err);
  }
};

/** Avisos vigentes filtrados por rol + contador de no leídos (para campanita y tab Avisos) */
exports.getMisAvisos = async (req, res) => {
  try {
    const filter = buildVisibilityFilter(req.user);
    const limit = Math.min(100, Math.max(5, parseInt(req.query.limit, 10) || 40));
    const avisos = await Aviso.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('creadoPor', 'nombre rol')
      .lean();

    const uid = String(req.user._id);
    let unreadCount = 0;
    const data = avisos.map((a) => {
      const leido = Array.isArray(a.leidoPor) && a.leidoPor.some((id) => String(id) === uid);
      if (!leido) unreadCount += 1;
      return { ...a, leido };
    });

    res.json({ success: true, data, unreadCount });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error al obtener avisos', error: err.message });
  }
};

/** Marcar un aviso como leído para el usuario actual */
exports.marcarLeido = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ success: false, message: 'ID inválido' });
  }
  try {
    await Aviso.updateOne(
      { _id: req.params.id },
      { $addToSet: { leidoPor: req.user._id } }
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error al marcar aviso como leído' });
  }
};

/** Marcar todos los avisos visibles del usuario como leídos */
exports.marcarTodosLeidos = async (req, res) => {
  try {
    const filter = buildVisibilityFilter(req.user);
    await Aviso.updateMany(filter, { $addToSet: { leidoPor: req.user._id } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error al marcar avisos como leídos' });
  }
};

/** Avisos vigentes (no vencidos) — para la sección del dashboard */
exports.getActivos = async (req, res) => {
  try {
    const avisos = await Aviso.find({ venceAt: { $gt: new Date() } })
      .sort({ createdAt: -1 })
      .limit(20)
      .populate('creadoPor', 'nombre')
      .lean();
    res.json({ success: true, data: avisos });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error al obtener avisos', error: err.message });
  }
};

/** Todos los avisos (ABM) */
exports.getAvisos = async (req, res) => {
  try {
    const avisos = await Aviso.find()
      .sort({ createdAt: -1 })
      .populate('creadoPor', 'nombre')
      .lean();
    res.json({ success: true, data: avisos });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error al obtener avisos', error: err.message });
  }
};

exports.createAviso = async (req, res) => {
  const { error, value } = validarAviso(req.body);
  if (error) return res.status(400).json({ success: false, message: error });

  try {
    const aviso = new Aviso({
      ...value,
      venceAt: calcularVenceAt(value.duracionValor, value.duracionUnidad),
      creadoPor: req.user._id,
    });
    await aviso.save();

    // No bloquea la respuesta: el envío push es best-effort
    notificarAdmins(aviso, req.user._id).catch((err) =>
      console.error('Error notificando avisos:', err.message)
    );

    registrarActividad({
      req,
      modulo: 'aviso',
      accion: 'crear_aviso',
      entidadId: aviso._id,
      entidadLabel: aviso.titulo || 'Aviso',
      resumen: `Creó el aviso/notificación "${aviso.titulo || aviso.mensaje?.slice(0, 60) || 'Sin título'}"`,
    });
    res.status(201).json({ success: true, data: aviso, message: 'Aviso creado' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error al crear aviso', error: err.message });
  }
};

exports.updateAviso = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ success: false, message: 'ID inválido' });
  }
  const { error, value } = validarAviso(req.body);
  if (error) return res.status(400).json({ success: false, message: error });

  try {
    const aviso = await Aviso.findById(req.params.id);
    if (!aviso) return res.status(404).json({ success: false, message: 'Aviso no encontrado' });

    const duracionCambio =
      aviso.duracionValor !== value.duracionValor || aviso.duracionUnidad !== value.duracionUnidad;

    aviso.titulo = value.titulo;
    aviso.mensaje = value.mensaje;
    aviso.duracionValor = value.duracionValor;
    aviso.duracionUnidad = value.duracionUnidad;
    // Solo recalcula el vencimiento si cambió la duración (no extiende al editar el texto)
    if (duracionCambio) {
      aviso.venceAt = calcularVenceAt(value.duracionValor, value.duracionUnidad);
    }
    await aviso.save();

    res.json({ success: true, data: aviso, message: 'Aviso actualizado' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error al actualizar aviso', error: err.message });
  }
};

exports.deleteAviso = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ success: false, message: 'ID inválido' });
  }
  try {
    const aviso = await Aviso.findByIdAndDelete(req.params.id);
    if (!aviso) return res.status(404).json({ success: false, message: 'Aviso no encontrado' });
    res.json({ success: true, message: 'Aviso eliminado' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error al eliminar aviso', error: err.message });
  }
};

module.exports.validarAviso = validarAviso;
module.exports.calcularVenceAt = calcularVenceAt;
module.exports.crearAvisoSistema = crearAvisoSistema;
