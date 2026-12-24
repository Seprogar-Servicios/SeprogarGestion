const Tarea = require('../models/Tarea');
const Material = require('../models/Material');
const TareaLiquidacion = require('../models/TareaLiquidacion');
const { isPrivilegedAdmin } = require('../utils/roles');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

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

// Configuración de multer para upload de comprobantes
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = 'uploads/comprobantes';
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: function (req, file, cb) {
    const allowedTypes = /jpeg|jpg|png|pdf/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);

    if (extname && mimetype) {
      return cb(null, true);
    } else {
      cb(new Error('Solo se permiten imágenes (jpeg, jpg, png) y PDF'));
    }
  }
});

// Obtener materiales de una tarea (proyección mínima + .lean() para respuesta rápida en móvil)
const getMaterialesTarea = async (req, res) => {
  try {
    const { tareaId } = req.params;
    const tarea = await Tarea.findById(tareaId)
      .select('tecnicos creadoPor materialesTarea')
      .populate('materialesTarea.material', 'nombre unidad precio')
      .populate('materialesTarea.tecnico', 'nombre')
      .lean();

    if (!tarea) {
      return res.status(404).json({
        success: false,
        message: 'Tarea no encontrada'
      });
    }

    if (!canAccessTarea(tarea, req.user)) {
      return res.status(403).json({
        success: false,
        message: 'No autorizado para ver los materiales de esta tarea'
      });
    }

    res.json({
      success: true,
      data: tarea.materialesTarea || []
    });
  } catch (error) {
    console.error('Error obteniendo materiales de tarea:', error);
    res.status(500).json({
      success: false,
      message: 'Error al obtener materiales de la tarea'
    });
  }
};

// Agregar material a tarea (Admin - desde lista existente)
const agregarMaterialAdmin = async (req, res) => {
  try {
    const { tareaId } = req.params;
    const { materialId, cantidad } = req.body;

    // Validar tarea
    const tarea = await Tarea.findById(tareaId);
    if (!tarea) {
      return res.status(404).json({
        success: false,
        message: 'Tarea no encontrada'
      });
    }

    // Validar material
    const material = await Material.findById(materialId);
    if (!material) {
      return res.status(404).json({
        success: false,
        message: 'Material no encontrado'
      });
    }

    // Validar stock disponible
    const stockDisponible = parseInt(material.cantidad || '0');
    if (cantidad > stockDisponible) {
      return res.status(400).json({
        success: false,
        message: `Stock insuficiente. El material tiene ${stockDisponible} ${material.unidad} disponibles y estás intentando agregar ${cantidad}.`
      });
    }

    // Descontar del stock del material
    material.cantidad = (parseInt(material.cantidad || '0') - cantidad).toString();
    await material.save();

    // Agregar material a tarea
    const nuevoMaterialTarea = {
      material: materialId,
      nombre: material.nombre,
      descripcion: material.descripcion || '',
      cantidad: cantidad || 1,
      unidad: material.unidad,
      precio: material.precio || 0,
      origen: material.origen || 'stock',
      agregadoPor: 'admin',
      observaciones: req.body.observaciones || ''
    };

    tarea.materialesTarea.push(nuevoMaterialTarea);
    await tarea.save();

    // Actualizar liquidación
    await actualizarLiquidacion(tareaId);

    const tareaActualizada = await Tarea.findById(tareaId).populate('materialesTarea.material');

    res.json({
      success: true,
      data: tareaActualizada.materialesTarea,
      message: 'Material agregado exitosamente'
    });
  } catch (error) {
    console.error('Error agregando material:', error);
    res.status(500).json({
      success: false,
      message: 'Error al agregar material a la tarea'
    });
  }
};

// Agregar múltiples materiales a tarea (Admin)
const agregarMultiplesMaterialesAdmin = async (req, res) => {
  try {
    const { tareaId } = req.params;
    const { materiales } = req.body; // Array de { materialId, cantidad, observaciones }

    // Validar tarea
    const tarea = await Tarea.findById(tareaId);
    if (!tarea) {
      return res.status(404).json({
        success: false,
        message: 'Tarea no encontrada'
      });
    }

    // Validar y agregar cada material
    const materialesAgregados = [];
    const errores = [];

    for (const item of materiales) {
      try {
        // Verificar si el material ya existe en la tarea
        const yaExiste = tarea.materialesTarea.some(m => m.material && m.material.toString() === item.materialId);
        if (yaExiste) {
          errores.push(`El material ya está en la tarea`);
          continue;
        }

        // Validar material
        const material = await Material.findById(item.materialId);
        if (!material) {
          errores.push(`Material no encontrado: ${item.materialId}`);
          continue;
        }

        // Validar stock
        const stockDisponible = parseInt(material.cantidad || '0');
        if (item.cantidad > stockDisponible) {
          errores.push(`Stock insuficiente para ${material.nombre}: ${stockDisponible} disponibles, ${item.cantidad} solicitados`);
          continue;
        }

        // Descontar del stock del material
        material.cantidad = (parseInt(material.cantidad || '0') - item.cantidad).toString();
        await material.save();

        // Agregar material a tarea
        const nuevoMaterialTarea = {
          material: item.materialId,
          nombre: material.nombre,
          descripcion: material.descripcion || '',
          cantidad: item.cantidad || 1,
          unidad: material.unidad,
          precio: material.precio || 0,
          origen: material.origen || 'stock',
          agregadoPor: 'admin',
          observaciones: item.observaciones || ''
        };

        tarea.materialesTarea.push(nuevoMaterialTarea);
        materialesAgregados.push(nuevoMaterialTarea);
      } catch (error) {
        console.error('Error agregando material:', error);
        errores.push(`Error al agregar material: ${item.materialId}`);
      }
    }

    await tarea.save();

    // Actualizar liquidación
    await actualizarLiquidacion(tareaId);

    const tareaActualizada = await Tarea.findById(tareaId).populate('materialesTarea.material');

    res.json({
      success: true,
      data: tareaActualizada.materialesTarea,
      message: `${materialesAgregados.length} materiales agregados exitosamente`,
      errores: errores.length > 0 ? errores : undefined
    });
  } catch (error) {
    console.error('Error agregando múltiples materiales:', error);
    res.status(500).json({
      success: false,
      message: 'Error al agregar múltiples materiales a la tarea'
    });
  }
};

// Agregar material a tarea (Técnico - manual con comprobante)
const agregarMaterialTecnico = async (req, res) => {
  try {
    const { tareaId } = req.params;
    const { nombre, descripcion, cantidad, unidad, precio, observaciones } = req.body;
    const userId = req.user._id;

    // Validar tarea
    const tarea = await Tarea.findById(tareaId);
    if (!tarea) {
      return res.status(404).json({
        success: false,
        message: 'Tarea no encontrada'
      });
    }

    // Validar que el usuario sea técnico de la tarea
    const esTecnicoAsignado = tarea.tecnicos.some(tec => tec.toString() === userId.toString());
    if (!esTecnicoAsignado) {
      return res.status(403).json({
        success: false,
        message: 'No eres técnico asignado a esta tarea'
      });
    }

    // Validar que se haya subido comprobante
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Debe subir un comprobante'
      });
    }

    // Agregar material a tarea
    const nuevoMaterialTarea = {
      nombre,
      descripcion: descripcion || '',
      cantidad: cantidad || 1,
      unidad: unidad || 'un',
      precio: precio || 0,
      origen: 'excedente',
      agregadoPor: 'tecnico',
      tecnico: userId,
      comprobante: {
        filename: req.file.filename,
        originalName: req.file.originalname,
        path: req.file.path,
        mimetype: req.file.mimetype,
        size: req.file.size,
        uploadDate: new Date()
      },
      estadoValidacion: 'pendiente',
      observaciones: observaciones || ''
    };

    tarea.materialesTarea.push(nuevoMaterialTarea);
    await tarea.save();

    const tareaActualizada = await Tarea.findById(tareaId).populate('materialesTarea.material').populate('materialesTarea.tecnico');

    res.json({
      success: true,
      data: tareaActualizada.materialesTarea,
      message: 'Material agregado exitosamente, pendiente de validación'
    });
  } catch (error) {
    console.error('Error agregando material técnico:', error);
    res.status(500).json({
      success: false,
      message: 'Error al agregar material a la tarea'
    });
  }
};

// Agregar múltiples materiales a tarea (Técnico - desde lista existente)
const agregarMultiplesMaterialesTecnico = async (req, res) => {
  try {
    const { tareaId } = req.params;
    const { materiales } = req.body;
    const userId = req.user._id;

    // Validar tarea
    const tarea = await Tarea.findById(tareaId);
    if (!tarea) {
      return res.status(404).json({
        success: false,
        message: 'Tarea no encontrada'
      });
    }

    // Validar que el usuario sea técnico de la tarea
    const esTecnicoAsignado = tarea.tecnicos.some(tec => tec.toString() === userId.toString());
    if (!esTecnicoAsignado) {
      return res.status(403).json({
        success: false,
        message: 'No eres técnico asignado a esta tarea'
      });
    }

    if (!materiales || !Array.isArray(materiales) || materiales.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Debe proporcionar al menos un material'
      });
    }

    const materialesAgregados = [];
    const errores = [];

    for (const item of materiales) {
      try {
        const { materialId, cantidad, observaciones } = item;

        // Validar material
        const material = await Material.findById(materialId);
        if (!material) {
          errores.push(`Material no encontrado: ${materialId}`);
          continue;
        }

        // Validar stock disponible
        const stockDisponible = parseInt(material.cantidad || '0');
        if (cantidad > stockDisponible) {
          errores.push(`Stock insuficiente para ${material.nombre}: ${stockDisponible} disponibles, ${cantidad} solicitados`);
          continue;
        }

        // Verificar si ya existe en la tarea
        const yaExiste = tarea.materialesTarea.some(m => 
          m.material?.toString() === materialId.toString()
        );
        if (yaExiste) {
          errores.push(`El material ${material.nombre} ya está en la tarea`);
          continue;
        }

        // Descontar del stock del material
        material.cantidad = (parseInt(material.cantidad || '0') - cantidad).toString();
        await material.save();

        // Agregar material a tarea
        const nuevoMaterialTarea = {
          material: materialId,
          nombre: material.nombre,
          descripcion: material.descripcion || '',
          cantidad: cantidad || 1,
          unidad: material.unidad,
          precio: material.precio || 0,
          origen: material.origen || 'stock',
          agregadoPor: 'tecnico',
          tecnico: userId,
          estadoValidacion: 'aprobado',
          observaciones: observaciones || ''
        };

        tarea.materialesTarea.push(nuevoMaterialTarea);
        materialesAgregados.push(material.nombre);
      } catch (error) {
        console.error('Error agregando material:', error);
        errores.push(`Error al agregar material: ${item.materialId}`);
      }
    }

    await tarea.save();

    // Actualizar liquidación
    await actualizarLiquidacion(tareaId);

    const tareaActualizada = await Tarea.findById(tareaId).populate('materialesTarea.material');

    res.json({
      success: true,
      data: tareaActualizada.materialesTarea,
      message: `${materialesAgregados.length} materiales agregados exitosamente`,
      errores: errores.length > 0 ? errores : undefined
    });
  } catch (error) {
    console.error('Error agregando múltiples materiales técnico:', error);
    res.status(500).json({
      success: false,
      message: 'Error al agregar múltiples materiales a la tarea'
    });
  }
};
const agregarMaterialTecnicoDesdeLista = async (req, res) => {
  try {
    const { tareaId } = req.params;
    const { materialId, cantidad } = req.body;
    const userId = req.user._id;

    // Validar tarea
    const tarea = await Tarea.findById(tareaId);
    if (!tarea) {
      return res.status(404).json({
        success: false,
        message: 'Tarea no encontrada'
      });
    }

    // Validar que el usuario sea técnico de la tarea
    const esTecnicoAsignado = tarea.tecnicos.some(tec => tec.toString() === userId.toString());
    if (!esTecnicoAsignado) {
      return res.status(403).json({
        success: false,
        message: 'No eres técnico asignado a esta tarea'
      });
    }

    // Validar material
    const material = await Material.findById(materialId);
    if (!material) {
      return res.status(404).json({
        success: false,
        message: 'Material no encontrado'
      });
    }

    // Validar stock disponible
    const stockDisponible = parseInt(material.cantidad || '0');
    if (cantidad > stockDisponible) {
      return res.status(400).json({
        success: false,
        message: `Stock insuficiente. El material tiene ${stockDisponible} ${material.unidad} disponibles y estás intentando agregar ${cantidad}.`
      });
    }

    // Descontar del stock del material
    material.cantidad = (parseInt(material.cantidad || '0') - cantidad).toString();
    await material.save();

    // Agregar material a tarea
    const nuevoMaterialTarea = {
      material: materialId,
      nombre: material.nombre,
      descripcion: material.descripcion || '',
      cantidad: cantidad || 1,
      unidad: material.unidad,
      precio: material.precio || 0,
      origen: material.origen || 'stock',
      agregadoPor: 'tecnico',
      tecnico: userId,
      estadoValidacion: 'aprobado',
      observaciones: req.body.observaciones || ''
    };

    tarea.materialesTarea.push(nuevoMaterialTarea);
    await tarea.save();

    // Actualizar liquidación
    await actualizarLiquidacion(tareaId);

    const tareaActualizada = await Tarea.findById(tareaId).populate('materialesTarea.material').populate('materialesTarea.tecnico');

    res.json({
      success: true,
      data: tareaActualizada.materialesTarea,
      message: 'Material agregado exitosamente desde el stock'
    });
  } catch (error) {
    console.error('Error agregando material técnico desde lista:', error);
    res.status(500).json({
      success: false,
      message: 'Error al agregar material a la tarea'
    });
  }
};

// Actualizar material de tarea
const actualizarMaterialTarea = async (req, res) => {
  try {
    const { tareaId, materialId } = req.params;
    const { nombre, cantidad, precio, observaciones } = req.body;
    const userId = req.user._id;
    const userRole = req.user.rol;

    const tarea = await Tarea.findById(tareaId);
    if (!tarea) {
      return res.status(404).json({
        success: false,
        message: 'Tarea no encontrada'
      });
    }

    const materialTarea = tarea.materialesTarea.id(materialId);
    if (!materialTarea) {
      return res.status(404).json({
        success: false,
        message: 'Material no encontrado en la tarea'
      });
    }

    // Validar permisos
    const isAdminUser = userRole === 'admin' || userRole === 'super_admin';
    if (!isAdminUser) {
      // Si es técnico, solo puede modificar materiales que él agregó
      if (materialTarea.agregadoPor === 'admin') {
        return res.status(403).json({
          success: false,
          message: 'No puedes modificar materiales agregados por el administrador'
        });
      }
      if (materialTarea.tecnico.toString() !== userId.toString()) {
        return res.status(403).json({
          success: false,
          message: 'No puedes modificar materiales agregados por otro técnico'
        });
      }
    }

    // Actualizar campos
    if (typeof nombre === 'string' && nombre.trim()) materialTarea.nombre = nombre.trim();
    if (cantidad !== undefined) materialTarea.cantidad = cantidad;
    if (precio !== undefined) materialTarea.precio = precio;
    if (observaciones !== undefined) materialTarea.observaciones = observaciones;

    await tarea.save();

    // Actualizar liquidación
    await actualizarLiquidacion(tareaId);

    const tareaActualizada = await Tarea.findById(tareaId).populate('materialesTarea.material');

    res.json({
      success: true,
      data: tareaActualizada.materialesTarea,
      message: 'Material actualizado exitosamente'
    });
  } catch (error) {
    console.error('Error actualizando material:', error);
    res.status(500).json({
      success: false,
      message: 'Error al actualizar material'
    });
  }
};

// Eliminar material de tarea
const eliminarMaterialTarea = async (req, res) => {
  try {
    const { tareaId, materialId } = req.params;
    const userId = req.user._id;
    const userRole = req.user.rol;

    const tarea = await Tarea.findById(tareaId);
    if (!tarea) {
      return res.status(404).json({
        success: false,
        message: 'Tarea no encontrada'
      });
    }

    const materialTarea = tarea.materialesTarea.id(materialId);
    if (!materialTarea) {
      return res.status(404).json({
        success: false,
        message: 'Material no encontrado en la tarea'
      });
    }

    // Validar permisos
    const isAdminUser = userRole === 'admin' || userRole === 'super_admin';
    if (!isAdminUser) {
      // Si es técnico, solo puede eliminar materiales que él agregó
      if (materialTarea.agregadoPor === 'admin') {
        return res.status(403).json({
          success: false,
          message: 'No puedes eliminar materiales agregados por el administrador'
        });
      }
      if (materialTarea.tecnico.toString() !== userId.toString()) {
        return res.status(403).json({
          success: false,
          message: 'No puedes eliminar materiales agregados por otro técnico'
        });
      }
    }

    // Si el material fue tomado del stock, devolver la cantidad al stock
    if (materialTarea.origen === 'stock' && materialTarea.material) {
      const material = await Material.findById(materialTarea.material);
      if (material) {
        const cantidadActual = parseInt(material.cantidad || '0');
        const cantidadADevolver = parseInt(materialTarea.cantidad || '0');
        material.cantidad = (cantidadActual + cantidadADevolver).toString();
        await material.save();
      }
    }

    // Eliminar comprobante si existe
    if (materialTarea.comprobante && materialTarea.comprobante.path) {
      fs.unlink(materialTarea.comprobante.path, (err) => {
        if (err) console.error('Error eliminando comprobante:', err);
      });
    }

    tarea.materialesTarea.pull(materialId);
    await tarea.save();

    // Actualizar liquidación
    await actualizarLiquidacion(tareaId);

    res.json({
      success: true,
      message: 'Material eliminado exitosamente'
    });
  } catch (error) {
    console.error('Error eliminando material:', error);
    res.status(500).json({
      success: false,
      message: 'Error al eliminar material'
    });
  }
};

// Validar comprobante (Admin)
const validarComprobante = async (req, res) => {
  try {
    const { tareaId, materialId } = req.params;
    const { estadoValidacion, observacionesValidacion } = req.body;
    const userId = req.user._id;

    // Solo admin o super_admin puede validar
    if (!isPrivilegedAdmin(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Solo el administrador puede validar comprobantes'
      });
    }

    const tarea = await Tarea.findById(tareaId);
    if (!tarea) {
      return res.status(404).json({
        success: false,
        message: 'Tarea no encontrada'
      });
    }

    const materialTarea = tarea.materialesTarea.id(materialId);
    if (!materialTarea) {
      return res.status(404).json({
        success: false,
        message: 'Material no encontrado en la tarea'
      });
    }

    // Validar que sea un material de técnico
    if (materialTarea.agregadoPor !== 'tecnico') {
      return res.status(400).json({
        success: false,
        message: 'Solo se pueden validar comprobantes de materiales agregados por técnicos'
      });
    }

    // Actualizar estado de validación
    materialTarea.estadoValidacion = estadoValidacion;
    materialTarea.fechaValidacion = new Date();
    materialTarea.validadoPor = userId;
    if (observacionesValidacion) {
      materialTarea.observaciones = observacionesValidacion;
    }

    await tarea.save();

    // Actualizar liquidación
    await actualizarLiquidacion(tareaId);

    const tareaActualizada = await Tarea.findById(tareaId).populate('materialesTarea.material').populate('materialesTarea.tecnico');

    res.json({
      success: true,
      data: tareaActualizada.materialesTarea,
      message: `Comprobante ${estadoValidacion} exitosamente`
    });
  } catch (error) {
    console.error('Error validando comprobante:', error);
    res.status(500).json({
      success: false,
      message: 'Error al validar comprobante'
    });
  }
};

// Descargar comprobante
const descargarComprobante = async (req, res) => {
  try {
    const { tareaId, materialId } = req.params;

    const tarea = await Tarea.findById(tareaId);
    if (!tarea) {
      return res.status(404).json({
        success: false,
        message: 'Tarea no encontrada'
      });
    }

    if (!canAccessTarea(tarea, req.user)) {
      return res.status(403).json({
        success: false,
        message: 'No autorizado para descargar comprobantes de esta tarea'
      });
    }

    const materialTarea = tarea.materialesTarea.id(materialId);
    if (!materialTarea || !materialTarea.comprobante) {
      return res.status(404).json({
        success: false,
        message: 'Comprobante no encontrado'
      });
    }

    const uploadsRoot = path.resolve(process.cwd(), 'uploads');
    const resolvedPath = path.resolve(process.cwd(), materialTarea.comprobante.path);
    if (!resolvedPath.startsWith(uploadsRoot + path.sep) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({
        success: false,
        message: 'Archivo de comprobante no encontrado'
      });
    }

    res.download(resolvedPath, materialTarea.comprobante.originalName);
  } catch (error) {
    console.error('Error descargando comprobante:', error);
    res.status(500).json({
      success: false,
      message: 'Error al descargar comprobante'
    });
  }
};

// Agregar material manual a tarea (Admin o Técnico - solo monto y concepto opcional, sin stock)
const agregarMaterialManual = async (req, res) => {
  try {
    const { tareaId } = req.params;
    const { nombre, descripcion, observaciones } = req.body;
    const rawMonto = req.body.monto !== undefined ? req.body.monto : req.body.precio;
    const monto = Number(rawMonto);
    const userId = req.user._id;
    const isAdmin = req.user.rol === 'admin' || req.user.rol === 'super_admin';

    if (rawMonto === undefined || rawMonto === '' || Number.isNaN(monto) || monto < 0) {
      return res.status(400).json({
        success: false,
        message: 'Debe ingresar un monto válido (mayor o igual a 0)'
      });
    }

    const tarea = await Tarea.findById(tareaId);
    if (!tarea) {
      return res.status(404).json({
        success: false,
        message: 'Tarea no encontrada'
      });
    }

    if (!isAdmin) {
      const esTecnicoAsignado = tarea.tecnicos.some(tec => tec.toString() === userId.toString());
      if (!esTecnicoAsignado) {
        return res.status(403).json({
          success: false,
          message: 'No eres técnico asignado a esta tarea'
        });
      }
    }

    const nombreFinal = typeof nombre === 'string' && nombre.trim() ? nombre.trim() : 'Materiales';

    const nuevoMaterialTarea = {
      nombre: nombreFinal,
      descripcion: typeof descripcion === 'string' ? descripcion.trim() : '',
      cantidad: 1,
      unidad: 'un',
      precio: monto,
      origen: 'excedente',
      agregadoPor: isAdmin ? 'admin' : 'tecnico',
      ...(isAdmin ? {} : { tecnico: userId }),
      ...(req.file
        ? {
            comprobante: {
              filename: req.file.filename,
              originalName: req.file.originalname,
              path: req.file.path,
              mimetype: req.file.mimetype,
              size: req.file.size,
              uploadDate: new Date()
            }
          }
        : {}),
      estadoValidacion: isAdmin ? 'aprobado' : (req.file ? 'pendiente' : 'aprobado'),
      observaciones: typeof observaciones === 'string' ? observaciones.trim() : ''
    };

    tarea.materialesTarea.push(nuevoMaterialTarea);
    await tarea.save();
    await actualizarLiquidacion(tareaId);

    const tareaActualizada = await Tarea.findById(tareaId)
      .populate('materialesTarea.material')
      .populate('materialesTarea.tecnico');

    res.json({
      success: true,
      data: tareaActualizada.materialesTarea,
      message: 'Material agregado exitosamente'
    });
  } catch (error) {
    console.error('Error agregando material manual:', error);
    res.status(500).json({
      success: false,
      message: 'Error al agregar material a la tarea'
    });
  }
};

// Sincroniza el total de materiales cargados en la solapa Materiales hacia TareaLiquidacion
const actualizarLiquidacion = async (tareaId) => {
  try {
    const tarea = await Tarea.findById(tareaId).select('materialesTarea');
    if (!tarea) return;

    const totalMateriales = (tarea.materialesTarea || [])
      .filter((m) => m.estadoValidacion !== 'rechazado')
      .reduce((acc, m) => acc + (Number(m.precio) || 0) * (Number(m.cantidad) || 0), 0);

    let liquidacion = await TareaLiquidacion.findOne({ tarea: tareaId });
    if (!liquidacion) {
      liquidacion = new TareaLiquidacion({ tarea: tareaId });
    }
    liquidacion.materiales = totalMateriales;
    await liquidacion.save();
  } catch (err) {
    console.error('Error sincronizando materiales con liquidación:', err?.message || err);
  }
};

module.exports = {
  getMaterialesTarea,
  agregarMaterialManual,
  agregarMaterialAdmin,
  agregarMultiplesMaterialesAdmin,
  agregarMaterialTecnico,
  agregarMaterialTecnicoDesdeLista,
  agregarMultiplesMaterialesTecnico,
  actualizarMaterialTarea,
  eliminarMaterialTarea,
  validarComprobante,
  descargarComprobante,
  upload
};
