const Observacion = require('../models/Observacion');
const Tarea = require('../models/Tarea');
const { isPrivilegedAdmin } = require('../utils/roles');

const canAccessTarea = (tarea, user) => {
  if (!tarea || !user) return false;
  if (isPrivilegedAdmin(user)) return true;
  const uid = (user._id || user.id).toString();
  const isCreator = tarea.creadoPor && tarea.creadoPor.toString() === uid;
  const isAssigned =
    Array.isArray(tarea.tecnicos) &&
    tarea.tecnicos.some((t) => (t?._id || t)?.toString() === uid);
  return isCreator || isAssigned;
};

// @desc    Obtener todas las observaciones de una tarea
// @route   GET /api/observaciones/tarea/:tareaId
// @access  Privado (admin o técnico asignado)
exports.getObservacionesByTarea = async (req, res, next) => {
  try {
    const { tareaId } = req.params;
    
    // Verificar que la tarea existe (solo campos mínimos para autorización)
    const tarea = await Tarea.findById(tareaId).select('creadoPor tecnicos').lean();
    if (!tarea) {
      return res.status(404).json({ message: 'Tarea no encontrada' });
    }
    if (!canAccessTarea(tarea, req.user)) {
      return res.status(403).json({ message: 'No autorizado para ver las observaciones de esta tarea' });
    }

    const observaciones = await Observacion.find({ tarea: tareaId })
      .sort({ fechaCreacion: -1 })
      .lean();

    res.status(200).json({
      success: true,
      count: observaciones.length,
      data: observaciones
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Crear una nueva observación
// @route   POST /api/observaciones
// @access  Privado (admin o técnico asignado)
exports.createObservacion = async (req, res, next) => {
  try {
    const { titulo, descripcion, tarea } = req.body;
    
    // Verificar que la tarea existe (solo campos mínimos para autorización)
    const tareaExistente = await Tarea.findById(tarea).select('creadoPor tecnicos').lean();
    if (!tareaExistente) {
      return res.status(404).json({ message: 'Tarea no encontrada' });
    }
    if (!canAccessTarea(tareaExistente, req.user)) {
      return res.status(403).json({ message: 'No autorizado para agregar observaciones a esta tarea' });
    }

    // Crear la observación
    const observacion = await Observacion.create({
      titulo,
      descripcion,
      tarea,
      creadoPor: req.user._id || req.user.id,
      modificadoPor: req.user._id || req.user.id
    });

    // Actualizar la fecha de modificación de la tarea
    await Tarea.findByIdAndUpdate(tarea, { fechaModificacion: Date.now() });

    res.status(201).json({
      success: true,
      data: observacion
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Actualizar una observación
// @route   PUT /api/observaciones/:id
// @access  Privado
exports.updateObservacion = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { titulo, descripcion } = req.body;

    // Buscar la observación
    let observacion = await Observacion.findById(id);
    
    if (!observacion) {
      return res.status(404).json({ message: 'Observación no encontrada' });
    }

    const uid = (req.user._id || req.user.id).toString();
    // Verificar que el usuario es el creador o es admin/super_admin
    if (observacion.creadoPor.toString() !== uid && !isPrivilegedAdmin(req.user)) {
      return res.status(403).json({ message: 'No autorizado para actualizar esta observación' });
    }

    // Actualizar la observación
    observacion = await Observacion.findByIdAndUpdate(
      id,
      { 
        titulo,
        descripcion,
        modificadoPor: req.user._id || req.user.id,
        fechaModificacion: Date.now()
      },
      { new: true, runValidators: true }
    );

    // Actualizar la fecha de modificación de la tarea
    await Tarea.findByIdAndUpdate(observacion.tarea, { fechaModificacion: Date.now() });

    res.status(200).json({
      success: true,
      data: observacion
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Eliminar una observación
// @route   DELETE /api/observaciones/:id
// @access  Privado
exports.deleteObservacion = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Buscar la observación
    const observacion = await Observacion.findById(id);
    
    if (!observacion) {
      return res.status(404).json({ message: 'Observación no encontrada' });
    }

    const uid = (req.user._id || req.user.id).toString();
    // Verificar que el usuario es el creador o es admin/super_admin
    if (observacion.creadoPor.toString() !== uid && !isPrivilegedAdmin(req.user)) {
      return res.status(403).json({ message: 'No autorizado para eliminar esta observación' });
    }

    // Guardar el ID de la tarea para actualizar su fecha de modificación
    const tareaId = observacion.tarea;
    
    // Eliminar la observación
    await observacion.deleteOne();

    // Actualizar la fecha de modificación de la tarea
    await Tarea.findByIdAndUpdate(tareaId, { fechaModificacion: Date.now() });

    res.status(200).json({
      success: true,
      data: {}
    });
  } catch (error) {
    next(error);
  }
};
