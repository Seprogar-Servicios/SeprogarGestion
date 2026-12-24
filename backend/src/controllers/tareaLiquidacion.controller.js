const TareaLiquidacion = require('../models/TareaLiquidacion');
const Tarea = require('../models/Tarea');
const { resolveCuentaCliente } = require('../utils/cuentaCliente');
const { getEspecialidadesMap } = require('../utils/catalogCache');
const { tareaLiquidacionSchema, tareaLiquidacionUpdateSchema } = require('../utils/validators');
const {
  generateLiquidacionesListPdf,
  generateCalculoMensualPdf,
} = require('../utils/liquidacionPdf');

// Obtener todas las liquidaciones (solo de tareas con técnico asignado)
exports.getLiquidaciones = async (req, res) => {
  try {
    // Pre-filtrar en MongoDB solo tareas activas con técnico asignado (evita traer huérfanas/archivadas)
    const tareaIds = await Tarea.find({ tecnicos: { $exists: true, $ne: [] } }).distinct('_id');
    if (tareaIds.length === 0) {
      return res.json({ data: [] });
    }

    const liquidaciones = await TareaLiquidacion
      .find({ tarea: { $in: tareaIds } })
      .populate({
        path: 'tarea',
        select: 'numero titulo estado fechaEjecucion cliente cuentaCliente proveedor tipoResolucion informeSeguro.estadoAprobacion tecnicos',
        populate: [
          {
            path: 'tecnicos',
            select: 'nombre email porcentajeTecnico especialidad',
            populate: { path: 'especialidad', select: 'nombre' },
          },
          {
            path: 'proveedor',
            select: 'nombre',
          },
        ],
      });

    // Filtrar liquidaciones donde la tarea existe (match funciona como filtro) y adjuntar seguro resuelto
    const liquidacionesFiltradas = liquidaciones
      .filter((l) => l.tarea !== null)
      .map((l) => {
        const obj = typeof l.toObject === 'function' ? l.toObject({ virtuals: true }) : l;
        const provNombre = obj.tarea?.proveedor?.nombre || '';
        const seguro = resolveCuentaCliente(
          `${provNombre} ${obj.tarea?.cliente || ''}`,
          obj.tarea?.cuentaCliente || provNombre
        );
        return { ...obj, seguro };
      });

    res.json({ data: liquidacionesFiltradas });
  } catch (err) {
    res.status(500).json({ message: 'Error al obtener liquidaciones', error: err.message });
  }
};

// Obtener liquidación por ID
exports.getLiquidacionById = async (req, res) => {
  try {
    const liquidacion = await TareaLiquidacion
      .findById(req.params.id)
      .populate({
        path: 'tarea',
        populate: {
          path: 'tecnicos',
          select: 'nombre email porcentajeTecnico'
        }
      });

    if (!liquidacion) {
      return res.status(404).json({ message: 'Liquidación no encontrada' });
    }

    res.json({ data: liquidacion });
  } catch (err) {
    res.status(500).json({ message: 'Error al obtener liquidación', error: err.message });
  }
};

// Crear liquidación
exports.createLiquidacion = async (req, res) => {
  const { error } = tareaLiquidacionSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.details[0].message });

  try {
    const liquidacion = new TareaLiquidacion(req.body);
    await liquidacion.save();
    const populated = await TareaLiquidacion
      .findById(liquidacion._id)
      .populate({
        path: 'tarea',
        populate: {
          path: 'tecnicos',
          select: 'nombre email porcentajeTecnico'
        }
      });
    res.status(201).json({ data: populated });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({ message: 'Ya existe una liquidación para esta tarea' });
    }
    res.status(500).json({ message: 'Error al crear liquidación', error: err.message });
  }
};

// Actualizar liquidación
exports.updateLiquidacion = async (req, res) => {
  const { error } = tareaLiquidacionUpdateSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.details[0].message });

  try {
    const liquidacion = await TareaLiquidacion.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true }
    ).populate({
      path: 'tarea',
      populate: {
        path: 'tecnicos',
        select: 'nombre email porcentajeTecnico'
      }
    });

    if (!liquidacion) {
      return res.status(404).json({ message: 'Liquidación no encontrada' });
    }

    // Sincronizar cambios de liquidación hacia tarea.informeSeguro para que el técnico y el panel rápido reflejen lo mismo
    const tareaId = liquidacion.tarea?._id || liquidacion.tarea;
    if (tareaId) {
      const mo = Number(liquidacion.manoObra || 0);
      const mat = Number(liquidacion.materiales || 0);
      await Tarea.findByIdAndUpdate(tareaId, {
        $set: {
          'informeSeguro.manoObra': mo,
          'informeSeguro.materiales': mat,
          'informeSeguro.presupuesto': mo + mat,
          'informeSeguro.cobertura': Number(liquidacion.cobertura || 0),
          'informeSeguro.excedente': Number(liquidacion.excedente || 0),
          'informeSeguro.materialReal': Number(liquidacion.materialReal || 0),
        },
      });
    }

    res.json({ data: liquidacion });
  } catch (err) {
    res.status(500).json({ message: 'Error al actualizar liquidación', error: err.message });
  }
};

// Eliminar liquidación
exports.deleteLiquidacion = async (req, res) => {
  try {
    const liquidacion = await TareaLiquidacion.findByIdAndDelete(req.params.id);
    if (!liquidacion) {
      return res.status(404).json({ message: 'Liquidación no encontrada' });
    }
    res.json({ message: 'Liquidación eliminada' });
  } catch (err) {
    res.status(500).json({ message: 'Error al eliminar liquidación', error: err.message });
  }
};

// Obtener liquidaciones por técnico
exports.getLiquidacionesByTecnico = async (req, res) => {
  try {
    const { tecnicoId } = req.params;
    const isAdmin = req.user?.rol === 'admin' || req.user?.rol === 'super_admin';

    // Evitar IDOR: un técnico solo puede consultar sus propias liquidaciones
    if (!isAdmin && String(tecnicoId) !== String(req.user?._id)) {
      return res.status(403).json({ message: 'No autorizado para ver liquidaciones de otro técnico' });
    }

    const mesParam =
      typeof req.query.mes === 'string' && /^\d{4}-\d{2}$/.test(req.query.mes)
        ? req.query.mes
        : null;
    const tareaFilter = { tecnicos: tecnicoId };
    if (mesParam) {
      tareaFilter.fechaEjecucion = { $gte: `${mesParam}-01`, $lte: `${mesParam}-31` };
    }

    const tareaIds = await Tarea.find(tareaFilter).distinct('_id');
    if (tareaIds.length === 0) {
      return res.json({ data: [] });
    }

    const tareaSelect = isAdmin
      ? 'numero titulo estado fechaEjecucion cliente cuentaCliente tecnicos'
      : 'numero titulo estado fechaEjecucion cliente tecnicos';

    const [liquidaciones, espMap] = await Promise.all([
      TareaLiquidacion.find({ tarea: { $in: tareaIds } }).populate({
        path: 'tarea',
        select: tareaSelect,
        populate: {
          path: 'tecnicos',
          select: 'nombre email porcentajeTecnico especialidad',
        },
      }),
      isAdmin ? getEspecialidadesMap() : Promise.resolve(null),
    ]);

    // Filtrar liquidaciones donde la tarea existe y tiene el técnico
    const liquidacionesFiltradas = liquidaciones.filter(l => l.tarea !== null);

    // Si es técnico, devolver SOLO campos que le corresponden (nunca finanzas/ganancias de la empresa ni cuenta/proveedor)
    if (!isAdmin) {
      const sanitizadas = liquidacionesFiltradas.map((l) => {
        const obj = typeof l.toObject === 'function' ? l.toObject({ virtuals: true }) : l;
        return {
          _id: obj._id,
          tarea: obj.tarea,
          manoObra: obj.manoObra || 0,
          materiales: obj.materiales || 0,
          excedente: obj.excedente || 0,
          materialReal: obj.materialReal || 0,
          pagoTecnico: obj.pagoTecnico || 0,
          pago15Dias: obj.pago15Dias || 0,
          createdAt: obj.createdAt,
          updatedAt: obj.updatedAt,
        };
      });
      return res.json({ data: sanitizadas });
    }

    // Para admin, hidratar especialidad de cada técnico desde memoria (sin nested populate)
    const hydrated = liquidacionesFiltradas.map((l) => {
      const obj = typeof l.toObject === 'function' ? l.toObject({ virtuals: true }) : l;
      if (espMap && Array.isArray(obj.tarea?.tecnicos)) {
        obj.tarea.tecnicos = obj.tarea.tecnicos.map((t) =>
          t && t.especialidad ? { ...t, especialidad: espMap.get(String(t.especialidad)) || t.especialidad } : t
        );
      }
      return obj;
    });

    res.json({ data: hydrated });
  } catch (err) {
    res.status(500).json({ message: 'Error al obtener liquidaciones por técnico', error: err.message });
  }
};

// Obtener liquidación por tarea
exports.getLiquidacionByTarea = async (req, res) => {
  try {
    const { tareaId } = req.params;

    const liquidacion = await TareaLiquidacion
      .findOne({ tarea: tareaId })
      .populate({
        path: 'tarea',
        populate: {
          path: 'tecnicos',
          select: 'nombre email porcentajeTecnico'
        }
      });

    if (!liquidacion) {
      return res.status(404).json({ message: 'Liquidación no encontrada para esta tarea' });
    }

    res.json({ data: liquidacion });
  } catch (err) {
    res.status(500).json({ message: 'Error al obtener liquidación por tarea', error: err.message });
  }
};

// Exportar liquidaciones del técnico a PDF
exports.exportLiquidacionesTecnico = async (req, res) => {
  try {
    const { tecnicoId } = req.params;
    const isAdmin = req.user?.rol === 'admin' || req.user?.rol === 'super_admin';

    if (!isAdmin && String(tecnicoId) !== String(req.user?._id)) {
      return res.status(403).json({ message: 'No autorizado para exportar liquidaciones de otro técnico' });
    }

    const liquidaciones = await TareaLiquidacion
      .find({})
      .populate({
        path: 'tarea',
        match: { tecnicos: { $in: [tecnicoId] } },
        populate: {
          path: 'tecnicos',
          select: 'nombre email porcentajeTecnico'
        }
      });

    const liquidacionesFiltradas = liquidaciones.filter(l => l.tarea !== null);

    if (liquidacionesFiltradas.length === 0) {
      return res.status(404).json({ message: 'No se encontraron liquidaciones para este técnico' });
    }

    const tecnicoNombre = liquidacionesFiltradas[0]?.tarea?.tecnicos?.[0]?.nombre || 'tecnico';
    const filename = `liquidaciones_${new Date().toISOString().split('T')[0]}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

    generateLiquidacionesListPdf(liquidacionesFiltradas, res, {
      title: 'Liquidaciones',
      subtitle: `Técnico: ${tecnicoNombre}  ·  ${new Date().toLocaleDateString('es-AR')}`,
      includeTecnico: false,
    });
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ message: 'Error al exportar liquidaciones', error: err.message });
    }
  }
};

// Exportar todas las liquidaciones (Admin) a PDF
exports.exportLiquidacionesAdmin = async (req, res) => {
  try {
    const liquidaciones = await TareaLiquidacion
      .find({})
      .populate({
        path: 'tarea',
        match: { tecnicos: { $exists: true, $ne: [] } },
        populate: {
          path: 'tecnicos',
          select: 'nombre email porcentajeTecnico'
        }
      });

    const liquidacionesFiltradas = liquidaciones.filter(l => l.tarea !== null);

    if (liquidacionesFiltradas.length === 0) {
      return res.status(404).json({ message: 'No se encontraron liquidaciones' });
    }

    const filename = `liquidaciones_admin_${new Date().toISOString().split('T')[0]}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

    // PDF orientado al técnico (sin Seprogar/ganancias). La UI admin sigue mostrando todo.
    generateLiquidacionesListPdf(liquidacionesFiltradas, res, {
      title: 'Liquidaciones',
      subtitle: `Listado para técnico  ·  ${new Date().toLocaleDateString('es-AR')}`,
      includeTecnico: true,
    });
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ message: 'Error al exportar liquidaciones', error: err.message });
    }
  }
};

// Exportar cálculo mensual (Admin) a PDF
exports.exportCalculoMensual = async (req, res) => {
  try {
    const { tecnico, mes } = req.query;

    const liquidaciones = await TareaLiquidacion
      .find({})
      .populate({
        path: 'tarea',
        match: { tecnicos: { $exists: true, $ne: [] } },
        populate: {
          path: 'tecnicos',
          select: 'nombre email porcentajeTecnico'
        }
      });

    const liquidacionesFiltradas = liquidaciones.filter(l => l.tarea !== null);

    const filtradasPorTecnico = tecnico
      ? liquidacionesFiltradas.filter(l => l.tarea?.tecnicos?.[0]?.nombre === tecnico)
      : liquidacionesFiltradas;

    const filtradasPorMes = mes
      ? filtradasPorTecnico.filter(l => l.tarea?.fechaEjecucion && l.tarea.fechaEjecucion.startsWith(mes))
      : filtradasPorTecnico;

    if (filtradasPorMes.length === 0) {
      return res.status(404).json({ message: 'No se encontraron liquidaciones para el cálculo mensual' });
    }

    const totals = filtradasPorMes.reduce((acc, l) => ({
      manoObra: acc.manoObra + (l.manoObra || 0),
      materiales: acc.materiales + (l.materiales || 0),
      cobertura: acc.cobertura + (l.cobertura || 0),
      excedente: acc.excedente + (l.excedente || 0),
      materialReal: acc.materialReal + (l.materialReal || 0),
      totalPresupuesto: acc.totalPresupuesto + (l.totalPresupuesto || 0),
      gananciaMaterial: acc.gananciaMaterial + (l.gananciaMaterial || 0),
      gananciaTotal: acc.gananciaTotal + (l.gananciaTotal || 0),
      repartida: acc.repartida + (l.repartida || 0),
      pagoTecnico: acc.pagoTecnico + (l.pagoTecnico || 0),
      futurgas: acc.futurgas + (l.futurgas || 0),
      pago15Dias: acc.pago15Dias + (l.pago15Dias || 0),
    }), {
      manoObra: 0,
      materiales: 0,
      cobertura: 0,
      excedente: 0,
      materialReal: 0,
      totalPresupuesto: 0,
      gananciaMaterial: 0,
      gananciaTotal: 0,
      repartida: 0,
      pagoTecnico: 0,
      futurgas: 0,
      pago15Dias: 0,
    });

    const filename = `calculo-mensual-${mes || 'todos'}-${tecnico || 'todos'}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

    generateCalculoMensualPdf(totals, res, {
      title: 'Cálculo mensual',
      tecnico: tecnico || null,
      mes: mes || null,
    });
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ message: 'Error al exportar cálculo mensual', error: err.message });
    }
  }
};

exports.getLiquidacionByNumeroTarea = async (req, res) => {
  try {
    const { numero } = req.params;
    
    // Buscar tarea por número
    const tarea = await Tarea.findOne({ numero });
    
    if (!tarea) {
      return res.status(404).json({ message: 'Tarea no encontrada' });
    }

    // Buscar liquidación por _id de tarea
    const liquidacion = await TareaLiquidacion
      .findOne({ tarea: tarea._id })
      .populate({
        path: 'tarea',
        populate: {
          path: 'tecnicos',
          select: 'nombre email porcentajeTecnico'
        }
      });

    if (!liquidacion) {
      return res.status(404).json({ message: 'Liquidación no encontrada' });
    }

    res.json({ data: liquidacion });
  } catch (err) {
    res.status(500).json({ message: 'Error al obtener liquidación por número de tarea', error: err.message });
  }
};
