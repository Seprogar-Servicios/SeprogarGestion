const ActividadLog = require('../models/ActividadLog');

/**
 * Registra un evento de auditoría de forma NO bloqueante y segura.
 * Nunca lanza excepciones ni interrumpe el flujo principal de la app.
 */
function registrarActividad({
  req,
  actor,
  modulo,
  accion,
  entidadId = '',
  entidadLabel = '',
  resumen = '',
  cambios = [],
  sensible = false,
}) {
  try {
    const user = actor || req?.user;
    if (!user || !user._id) return;

    const rol = user.rol || 'usuario';
    if (!['super_admin', 'admin', 'usuario'].includes(rol)) return;

    const categoria = rol === 'usuario' ? 'tecnico' : 'admin';

    ActividadLog.create({
      actor: user._id,
      actorNombre: user.nombre || user.email || 'Usuario',
      actorRol: rol,
      categoria,
      modulo,
      accion,
      sensible: Boolean(sensible),
      entidadId: entidadId ? String(entidadId) : '',
      entidadLabel: String(entidadLabel || '').slice(0, 180),
      resumen: String(resumen || accion).slice(0, 320),
      cambios: Array.isArray(cambios) ? cambios.slice(0, 12) : [],
    }).catch((err) => {
      console.error('Error guardando ActividadLog:', err?.message || err);
    });
  } catch (err) {
    console.error('Error en registrarActividad:', err?.message || err);
  }
}

module.exports = { registrarActividad };
