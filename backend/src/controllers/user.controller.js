const Usuario = require('../models/User');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { userRegisterSchema, userUpdateSchema } = require('../utils/validators');
const Joi = require('joi');
const { isSuperAdmin, isPrivilegedAdmin, isProtectedSuperAdmin } = require('../utils/roles');
const { registrarActividad } = require('../utils/actividadLogger');
const { normalizeColor, nextAvailableColor } = require('../utils/tecnicoColors');

/** UI puede mandar 0–100; en DB siempre fracción 0–1. */
const normalizePorcentajeTecnicoBody = (body) => {
  if (!body || typeof body !== 'object') return body;
  if (!Object.prototype.hasOwnProperty.call(body, 'porcentajeTecnico')) return body;
  const raw = body.porcentajeTecnico;
  if (raw === '' || raw == null) {
    delete body.porcentajeTecnico;
    return body;
  }
  let n = Number(raw);
  if (Number.isNaN(n)) {
    delete body.porcentajeTecnico;
    return body;
  }
  if (n > 1) n = n / 100;
  body.porcentajeTecnico = Math.min(1, Math.max(0, Math.round(n * 10000) / 10000));
  return body;
};

/** Normaliza especialidades[] + especialidad (legacy = primera). */
const applyEspecialidadesPayload = (payload) => {
  if (!payload || typeof payload !== 'object') return payload;
  const hasArr = Object.prototype.hasOwnProperty.call(payload, 'especialidades');
  const hasOne = Object.prototype.hasOwnProperty.call(payload, 'especialidad');
  if (!hasArr && !hasOne) return payload;

  let ids = [];
  if (hasArr && Array.isArray(payload.especialidades)) {
    ids = payload.especialidades.map((x) => String(x || '').trim()).filter(Boolean);
  } else if (hasOne && payload.especialidad) {
    ids = [String(payload.especialidad).trim()].filter(Boolean);
  }
  ids = [...new Set(ids.filter((id) => id && id !== 'null' && id !== 'undefined'))];
  payload.especialidades = ids;
  payload.especialidad = ids[0] || null;
  return payload;
};

const collectUsedColors = async (excludeUserId = null) => {
  const filtro = { color: { $type: 'string', $ne: '' } };
  if (excludeUserId) filtro._id = { $ne: excludeUserId };
  const rows = await Usuario.find(filtro).select('color').lean();
  return new Set(rows.map((r) => String(r.color).toUpperCase()));
};

const assertUniqueTecnicoColor = async (color, excludeUserId = null) => {
  const normalized = normalizeColor(color);
  if (!normalized) {
    return { ok: false, status: 400, message: 'color inválido (usar #RRGGBB)' };
  }
  const filtro = { color: new RegExp(`^${normalized}$`, 'i') };
  if (excludeUserId) filtro._id = { $ne: excludeUserId };
  const taken = await Usuario.findOne(filtro).select('_id nombre email');
  if (taken) {
    return {
      ok: false,
      status: 409,
      message: `Ese color ya lo usa ${taken.nombre || taken.email}`,
    };
  }
  return { ok: true, color: normalized };
};

/** Solo acepta coords del autocomplete. Nunca geocodifica texto libre. */
const resolveUbicacionBase = (localidad, direccionLegacy, clientCoords = null) => {
  if (
    clientCoords &&
    Number.isFinite(Number(clientCoords.lat)) &&
    Number.isFinite(Number(clientCoords.lng))
  ) {
    return {
      lat: Number(clientCoords.lat),
      lng: Number(clientCoords.lng),
      actualizadoAt: new Date(),
    };
  }
  return null;
};

const countSuperAdmins = async (excludeId = null) => {
  const filter = { rol: 'super_admin' };
  if (excludeId) {
    filter._id = { $ne: excludeId };
  }
  return Usuario.countDocuments(filter);
};

const assertCanManageTarget = async (actor, target) => {
  if (!target) {
    return { ok: false, status: 404, message: 'Usuario no encontrado' };
  }

  // Nadie (excepto otro super_admin) tiene poder sobre un super_admin
  if (isSuperAdmin(target) && !isSuperAdmin(actor)) {
    return {
      ok: false,
      status: 403,
      message: 'No autorizado: no podés modificar un Super Admin',
    };
  }

  return { ok: true };
};

const assertSuperAdminQuota = async ({ demotingSuper, targetId }) => {
  if (demotingSuper) {
    const remaining = await countSuperAdmins(targetId);
    if (remaining < 1) {
      // Bloquear si sería el último super_admin del sistema
      const total = await countSuperAdmins();
      if (total <= 1) {
        return {
          ok: false,
          status: 400,
          message: 'Debe existir al menos un Super Admin en el sistema',
        };
      }
    }
  }

  return { ok: true };
};

// Crear usuario (admin / super_admin)
exports.createUser = async (req, res) => {
  normalizePorcentajeTecnicoBody(req.body);
  const { error } = userRegisterSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.details[0].message });
  try {
    const requestedRol = req.body.rol;

    if (requestedRol === 'super_admin' && !isSuperAdmin(req.user)) {
      return res.status(403).json({ message: 'Solo un Super Admin puede crear otro Super Admin' });
    }

    if (requestedRol === 'super_admin') {
      const quota = await assertSuperAdminQuota({ creatingSuper: true });
      if (!quota.ok) return res.status(quota.status).json({ message: quota.message });
    }

    const exists = await Usuario.findOne({ email: req.body.email });
    if (exists) return res.status(409).json({ message: 'Email ya registrado' });
    const hash = await bcrypt.hash(req.body.password, 10);
    const payload = applyEspecialidadesPayload({ ...req.body, password: hash, aprobado: true });

    // Color único solo para técnicos (rol usuario)
    if (requestedRol === 'usuario') {
      const requested = normalizeColor(payload.color);
      if (requested) {
        const check = await assertUniqueTecnicoColor(requested);
        if (!check.ok) return res.status(check.status).json({ message: check.message });
        payload.color = check.color;
      } else {
        const used = await collectUsedColors();
        const auto = nextAvailableColor(used);
        if (!auto) {
          return res.status(400).json({ message: 'No hay colores libres para asignar al técnico' });
        }
        payload.color = auto;
      }
    } else {
      payload.color = null;
    }

    if (payload.ubicacionBase || payload.localidad || payload.direccion) {
      const base = resolveUbicacionBase(
        payload.localidad,
        payload.direccion,
        payload.ubicacionBase
      );
      if (base) payload.ubicacionBase = base;
      else delete payload.ubicacionBase;
    }
    const usuario = new Usuario(payload);
    await usuario.save();
    res.status(201).json({
      success: true,
      data: usuario,
      message: 'Usuario creado',
    });
  } catch (err) {
    if (err && err.code === 11000 && String(err.message || '').includes('color')) {
      return res.status(409).json({ message: 'Ese color ya está asignado a otro técnico' });
    }
    res.status(500).json({ message: 'Error al crear usuario', error: err.message });
  }
};

// Listar usuarios (admin / super_admin)
exports.getUsers = async (req, res) => {
  try {
    const { getEspecialidadesMap } = require('../utils/catalogCache');
    const filtro = isSuperAdmin(req.user) ? {} : { rol: { $ne: 'super_admin' } };
    const [rawUsuarios, espMap] = await Promise.all([
      Usuario.find(filtro).select('-password -__v').lean(),
      getEspecialidadesMap(),
    ]);
    const usuarios = rawUsuarios.map((u) => ({
      ...u,
      especialidad: u.especialidad ? (espMap.get(String(u.especialidad)) || u.especialidad) : u.especialidad,
      especialidades: Array.isArray(u.especialidades)
        ? u.especialidades.map((id) => espMap.get(String(id)) || id)
        : u.especialidades,
    }));
    res.json({ success: true, data: usuarios });
  } catch (err) {
    res.status(500).json({ message: 'Error al obtener usuarios', error: err.message });
  }
};

// Actualizar usuario
exports.updateUser = async (req, res) => {
  normalizePorcentajeTecnicoBody(req.body);
  const { error } = userUpdateSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.details[0].message });
  try {
    const target = await Usuario.findById(req.params.id);
    const canManage = await assertCanManageTarget(req.user, target);
    if (!canManage.ok) {
      return res.status(canManage.status).json({ message: canManage.message });
    }

    const newRol = req.body.rol;
    const promotingToSuper = newRol === 'super_admin' && target.rol !== 'super_admin';
    const demotingSuper = target.rol === 'super_admin' && newRol && newRol !== 'super_admin';

    if (newRol && newRol !== target.rol && !isSuperAdmin(req.user)) {
      return res.status(403).json({ message: 'Solo un Super Admin puede cambiar el rol de un usuario' });
    }

    if (demotingSuper && isProtectedSuperAdmin(target)) {
      return res.status(403).json({
        message: 'El Super Admin principal está protegido y no se le puede cambiar el rol',
      });
    }

    if ((promotingToSuper || (newRol === 'super_admin')) && !isSuperAdmin(req.user)) {
      return res.status(403).json({ message: 'Solo un Super Admin puede asignar el rol Super Admin' });
    }

    if (demotingSuper && !isSuperAdmin(req.user)) {
      return res.status(403).json({ message: 'No autorizado' });
    }

    const quota = await assertSuperAdminQuota({
      promotingToSuper,
      demotingSuper,
      targetId: target._id,
    });
    if (!quota.ok) return res.status(quota.status).json({ message: quota.message });

    // Un super_admin no puede quitarse el rol a sí mismo si es el último
    if (
      demotingSuper &&
      String(req.user._id) === String(target._id)
    ) {
      const total = await countSuperAdmins();
      if (total <= 1) {
        return res.status(400).json({
          message: 'No podés quitarte el rol de Super Admin siendo el único',
        });
      }
    }

    const updatePayload = applyEspecialidadesPayload({ ...req.body });
    if (updatePayload.password) {
      updatePayload.password = await bcrypt.hash(updatePayload.password, 10);
    }

    const effectiveRol = updatePayload.rol || target.rol;
    if (Object.prototype.hasOwnProperty.call(updatePayload, 'color') || effectiveRol === 'usuario') {
      if (effectiveRol === 'usuario') {
        const requested = normalizeColor(
          Object.prototype.hasOwnProperty.call(updatePayload, 'color')
            ? updatePayload.color
            : target.color
        );
        if (requested) {
          const check = await assertUniqueTecnicoColor(requested, target._id);
          if (!check.ok) return res.status(check.status).json({ message: check.message });
          updatePayload.color = check.color;
        } else if (!target.color) {
          const used = await collectUsedColors(target._id);
          const auto = nextAvailableColor(used);
          if (!auto) {
            return res.status(400).json({ message: 'No hay colores libres para asignar al técnico' });
          }
          updatePayload.color = auto;
        } else if (Object.prototype.hasOwnProperty.call(updatePayload, 'color') && !requested) {
          return res.status(400).json({ message: 'El técnico debe tener un color válido' });
        }
      } else {
        updatePayload.color = null;
      }
    }

    const localidadChanged =
      Object.prototype.hasOwnProperty.call(updatePayload, 'localidad') &&
      updatePayload.localidad !== target.localidad;
    const direccionChanged =
      Object.prototype.hasOwnProperty.call(updatePayload, 'direccion') &&
      updatePayload.direccion !== target.direccion;
    const clientBase = Object.prototype.hasOwnProperty.call(updatePayload, 'ubicacionBase')
      ? updatePayload.ubicacionBase
      : null;

    if (
      clientBase ||
      localidadChanged ||
      (direccionChanged && !updatePayload.localidad && !target.localidad)
    ) {
      const base = resolveUbicacionBase(
        updatePayload.localidad ?? target.localidad,
        updatePayload.direccion ?? target.direccion,
        clientBase
      );
      if (base) {
        updatePayload.ubicacionBase = base;
      } else if (localidadChanged || direccionChanged) {
        // Texto cambió sin sugerencia: no conservar coords viejas ni inventar
        updatePayload.ubicacionBase = undefined;
      } else {
        delete updatePayload.ubicacionBase;
      }
    }

    let usuario;
    try {
      usuario = await Usuario.findByIdAndUpdate(req.params.id, updatePayload, { new: true });
    } catch (err) {
      if (err && err.code === 11000 && String(err.message || '').includes('color')) {
        return res.status(409).json({ message: 'Ese color ya está asignado a otro técnico' });
      }
      throw err;
    }
    if (!usuario) return res.status(404).json({ message: 'Usuario no encontrado' });
    const { invalidateAuthUserCache } = require('../middlewares/auth');
    invalidateAuthUserCache(req.params.id);
    if (newRol && newRol !== target.rol) {
      registrarActividad({
        req,
        modulo: 'usuario',
        accion: 'cambiar_rol',
        sensible: true,
        entidadId: target._id,
        entidadLabel: `${target.nombre} (${target.email})`,
        resumen: `Cambió rol de ${target.nombre}: ${target.rol} → ${newRol}`,
        cambios: [{ campo: 'rol', antes: target.rol, despues: newRol }],
      });
    }
    res.json({ message: 'Usuario actualizado', usuario });
  } catch (err) {
    res.status(500).json({ message: 'Error al actualizar usuario', error: err.message });
  }
};

// Eliminar usuario
exports.deleteUser = async (req, res) => {
  try {
    const target = await Usuario.findById(req.params.id);
    const canManage = await assertCanManageTarget(req.user, target);
    if (!canManage.ok) {
      return res.status(canManage.status).json({ message: canManage.message });
    }

    if (isSuperAdmin(target)) {
      if (!isSuperAdmin(req.user)) {
        return res.status(403).json({ message: 'No autorizado' });
      }
      if (isProtectedSuperAdmin(target)) {
        return res.status(403).json({
          message: 'El Super Admin principal está protegido y no puede ser eliminado',
        });
      }
      const total = await countSuperAdmins();
      if (total <= 1) {
        return res.status(400).json({ message: 'No se puede eliminar el último Super Admin' });
      }
      if (String(req.user._id) === String(target._id)) {
        return res.status(400).json({ message: 'No podés eliminarte a vos mismo' });
      }
    }

    await Usuario.findByIdAndDelete(req.params.id);
    const { invalidateAuthUserCache } = require('../middlewares/auth');
    invalidateAuthUserCache(req.params.id);
    registrarActividad({
      req,
      modulo: 'usuario',
      accion: 'eliminar',
      sensible: true,
      entidadId: target._id,
      entidadLabel: `${target.nombre} (${target.email})`,
      resumen: `Eliminó al usuario ${target.nombre} (${target.rol})`,
    });
    res.json({ message: 'Usuario eliminado' });
  } catch (err) {
    res.status(500).json({ message: 'Error al eliminar usuario', error: err.message });
  }
};

// Aprobar usuario
exports.approveUser = async (req, res) => {
  try {
    const target = await Usuario.findById(req.params.id);
    const canManage = await assertCanManageTarget(req.user, target);
    if (!canManage.ok) {
      return res.status(canManage.status).json({ message: canManage.message });
    }

    const updates = { aprobado: true };
    if (target.rol === 'usuario' && !normalizeColor(target.color)) {
      const used = await collectUsedColors(target._id);
      const auto = nextAvailableColor(used);
      if (auto) updates.color = auto;
    }

    const usuario = await Usuario.findByIdAndUpdate(req.params.id, updates, { new: true });
    if (!usuario) return res.status(404).json({ message: 'Usuario no encontrado' });
    const { invalidateAuthUserCache } = require('../middlewares/auth');
    invalidateAuthUserCache(req.params.id);
    res.json({ message: 'Usuario aprobado', usuario });
  } catch (err) {
    res.status(500).json({ message: 'Error al aprobar usuario', error: err.message });
  }
};

// Listar usuarios pendientes
exports.getPendingUsers = async (req, res) => {
  try {
    const usuarios = await Usuario.find({ aprobado: false })
      .populate('especialidad', 'nombre')
      .populate('especialidades', 'nombre');
    res.json({ success: true, data: usuarios });
  } catch (err) {
    res.status(500).json({ message: 'Error al obtener usuarios pendientes', error: err.message });
  }
};

// Reset password
exports.resetUserPassword = async (req, res) => {
  try {
    const { id } = req.params;
    const target = await Usuario.findById(id);
    const canManage = await assertCanManageTarget(req.user, target);
    if (!canManage.ok) {
      return res.status(canManage.status).json({
        success: false,
        message: canManage.message,
      });
    }

    const generateRandomPassword = () => {
      const length = 12;
      const charset = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*';
      let password = '';
      for (let i = 0; i < length; i++) {
        password += charset.charAt(crypto.randomInt(charset.length));
      }
      return password;
    };

    const newPassword = generateRandomPassword();
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    const user = await Usuario.findByIdAndUpdate(
      id,
      { password: hashedPassword, $inc: { tokenVersion: 1 } },
      { new: true }
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'Usuario no encontrado',
      });
    }

    res.json({
      success: true,
      message: 'Contraseña restablecida exitosamente',
      data: {
        newPassword,
        user: {
          id: user._id,
          email: user.email,
          nombre: user.nombre,
        },
      },
    });
  } catch (error) {
    console.error('Error al restablecer contraseña:', error);
    res.status(500).json({
      success: false,
      message: 'Error al restablecer la contraseña',
      error: error.message,
    });
  }
};

exports.getCurrentUser = async (req, res) => {
  try {
    const user = await Usuario.findById(req.user.id || req.user._id).select('-password');
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'Usuario no encontrado',
      });
    }
    res.json({
      success: true,
      data: user,
    });
  } catch (error) {
    console.error('Error al obtener usuario actual:', error);
    res.status(500).json({
      success: false,
      message: 'Error al obtener los datos del usuario',
      error: error.message,
    });
  }
};

exports.updateProfile = async (req, res) => {
  try {
    // Solo campos de perfil; rol/aprobado/porcentaje jamás vía este endpoint
    const profileSchema = Joi.object({
      nombre: Joi.string().optional(),
      email: Joi.string().email().optional(),
      password: Joi.string().min(6).optional(),
      telefono: Joi.string().optional().allow(null, ''),
      direccion: Joi.string().optional().allow(null, ''),
      localidad: Joi.string().optional().allow(null, ''),
      ubicacionBase: Joi.object({
        lat: Joi.number().min(-90).max(90).required(),
        lng: Joi.number().min(-180).max(180).required(),
      })
        .optional()
        .allow(null),
    });

    const { error, value } = profileSchema.validate(req.body, {
      stripUnknown: true,
      abortEarly: true,
    });
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.details[0].message,
      });
    }

    const userId = req.user.id || req.user._id;
    const updateData = {};
    if (value.nombre !== undefined) updateData.nombre = value.nombre;
    if (value.email !== undefined) updateData.email = value.email;
    if (value.telefono !== undefined) updateData.telefono = value.telefono;
    if (value.direccion !== undefined) updateData.direccion = value.direccion;
    if (value.localidad !== undefined) updateData.localidad = value.localidad;
    if (value.password) {
      updateData.password = await bcrypt.hash(value.password, 10);
    }

    const current = await Usuario.findById(userId);
    if (!current) {
      return res.status(404).json({
        success: false,
        message: 'Usuario no encontrado',
      });
    }

    const localidadChanged =
      Object.prototype.hasOwnProperty.call(updateData, 'localidad') &&
      updateData.localidad !== current.localidad;
    const direccionChanged =
      Object.prototype.hasOwnProperty.call(updateData, 'direccion') &&
      updateData.direccion !== current.direccion;
    const clientBase =
      value.ubicacionBase !== undefined ? value.ubicacionBase : null;

    if (
      clientBase ||
      localidadChanged ||
      (direccionChanged && !updateData.localidad && !current.localidad)
    ) {
      const base = resolveUbicacionBase(
        updateData.localidad ?? current.localidad,
        updateData.direccion ?? current.direccion,
        clientBase
      );
      if (base) {
        updateData.ubicacionBase = base;
      } else if (localidadChanged || direccionChanged) {
        updateData.ubicacionBase = null;
      }
    }

    const usuario = await Usuario.findByIdAndUpdate(userId, updateData, { new: true }).select(
      '-password'
    );

    res.json({
      success: true,
      message: 'Perfil actualizado exitosamente',
      data: usuario,
    });
  } catch (error) {
    console.error('Error al actualizar perfil:', error);
    res.status(500).json({
      success: false,
      message: 'Error al actualizar el perfil',
      error: error.message,
    });
  }
};

exports.changePassword = async (req, res) => {
  try {
    const schema = Joi.object({
      currentPassword: Joi.string().required(),
      newPassword: Joi.string().min(6).required(),
    });

    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.details[0].message,
      });
    }

    const { currentPassword, newPassword } = req.body;
    const userId = req.user.id || req.user._id;

    const user = await Usuario.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'Usuario no encontrado',
      });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({
        success: false,
        message: 'La contraseña actual es incorrecta',
      });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    res.json({
      success: true,
      message: 'Contraseña actualizada exitosamente',
    });
  } catch (error) {
    console.error('Error al cambiar contraseña:', error);
    res.status(500).json({
      success: false,
      message: 'Error al cambiar la contraseña',
      error: error.message,
    });
  }
};

// Export helpers for tests if needed
exports._internal = { countSuperAdmins, assertCanManageTarget, isPrivilegedAdmin };
