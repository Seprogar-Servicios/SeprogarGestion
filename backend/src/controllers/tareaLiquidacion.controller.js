const TareaLiquidacion = require('../models/TareaLiquidacion');
const Tarea = require('../models/Tarea');
const { resolveCuentaCliente } = require('../utils/cuentaCliente');
const Usuario = require('../models/User');
const { cargarLiquidaciones, CON_TECNICO } = require('../utils/liquidacionesQuery');
const { buildPeriodoTareaFilter } = require('../utils/periodoFilter');
const { tareaLiquidacionSchema, tareaLiquidacionUpdateSchema } = require('../utils/validators');
const {
  generateLiquidacionesListPdf,
  generateCalculoMensualPdf,
} = require('../utils/liquidacionPdf');
const { generarReciboTecnicoExcel } = require('../utils/reciboTecnicoExcel');
const { isPrivilegedAdmin } = require('../utils/roles');

/**
 * Obtener todas las liquidaciones (solo de tareas con técnico asignado).
 * Con ?periodoDesde&periodoHasta (YYYY-MM-DD) trae solo las cercanas a ese período (Análisis).
 */
exports.getLiquidaciones = async (req, res) => {
  try {
    const liquidaciones = await cargarLiquidaciones({
      tareaFilter: {
        ...CON_TECNICO,
        ...buildPeriodoTareaFilter(req.query.periodoDesde, req.query.periodoHasta),
      },
      tareaSelect:
        'numero titulo estado fechaEjecucion cliente cuentaCliente proveedor tipoResolucion informeSeguro.estadoAprobacion',
      tecnicoSelect: 'nombre email porcentajeTecnico especialidad',
      conEspecialidad: true,
      conProveedor: true,
    });

    // Adjuntar seguro resuelto
    const data = liquidaciones.map((l) => {
      const provNombre = l.tarea.proveedor?.nombre || '';
      const seguro = resolveCuentaCliente(
        `${provNombre} ${l.tarea.cliente || ''}`,
        l.tarea.cuentaCliente || provNombre
      );
      const tarea = {
        ...l.tarea,
        cuentaCliente: l.tarea.cuentaCliente ?? '',
        tipoResolucion: l.tarea.tipoResolucion ?? '',
        informeSeguro: { estadoAprobacion: l.tarea.informeSeguro?.estadoAprobacion ?? '' },
      };
      return { ...l, tarea, seguro };
    });

    res.json({ data });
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

    const liquidaciones = await cargarLiquidaciones({
      tareaFilter,
      tareaSelect: isAdmin
        ? 'numero titulo estado fechaEjecucion cliente cuentaCliente'
        : 'numero titulo estado fechaEjecucion cliente',
      tecnicoSelect: 'nombre email porcentajeTecnico especialidad',
      conEspecialidad: isAdmin,
    });

    // Si es técnico, devolver SOLO campos que le corresponden (nunca finanzas/ganancias de la empresa ni cuenta/proveedor)
    if (!isAdmin) {
      const sanitizadas = liquidaciones.map((l) => ({
        _id: l._id,
        tarea: l.tarea,
        manoObra: l.manoObra || 0,
        materiales: l.materiales || 0,
        excedente: l.excedente || 0,
        materialReal: l.materialReal || 0,
        pagoTecnico: l.pagoTecnico || 0,
        pago15Dias: l.pago15Dias || 0,
        createdAt: l.createdAt,
        updatedAt: l.updatedAt,
      }));
      return res.json({ data: sanitizadas });
    }

    res.json({ data: liquidaciones });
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

// Recibo de sueldo del técnico en Excel (formato simple de SEPROGAR)
exports.exportReciboTecnicoExcel = async (req, res) => {
  try {
    const { tecnicoId } = req.params;
    const isAdmin = isPrivilegedAdmin(req.user);

    if (!isAdmin && String(tecnicoId) !== String(req.user?._id)) {
      return res.status(403).json({ message: 'No autorizado para descargar el recibo de otro técnico' });
    }

    const mes =
      typeof req.query.mes === 'string' && /^\d{4}-\d{2}$/.test(req.query.mes) ? req.query.mes : null;
    const quincena = ['q1', 'q2', 'ambas'].includes(req.query.quincena) ? req.query.quincena : 'ambas';

    if (!mes) {
      return res.status(400).json({ message: 'Indicá el mes del recibo.' });
    }

    const tecnico = await Usuario.findById(tecnicoId).select('nombre').lean();
    if (!tecnico) {
      return res.status(404).json({ message: 'Técnico no encontrado' });
    }

    const liquidaciones = await cargarLiquidaciones({
      tareaFilter: {
        tecnicos: tecnicoId,
        fechaEjecucion: { $gte: `${mes}-01`, $lte: `${mes}-31` },
      },
      tareaSelect: 'numero fechaEjecucion cliente',
      tecnicoSelect: 'nombre porcentajeTecnico',
    });

    const buffer = await generarReciboTecnicoExcel({
      tecnicoNombre: tecnico.nombre,
      mes,
      quincena,
      liquidaciones,
    });

    if (!buffer) {
      return res.status(404).json({ message: 'No hay liquidaciones para ese período' });
    }

    const safeName = String(tecnico.nombre || 'tecnico').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `recibo_${safeName}_${mes}_${quincena}.xlsx`;

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.send(Buffer.from(buffer));
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ message: 'Error al generar el recibo', error: err.message });
    }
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

    const liquidacionesFiltradas = await cargarLiquidaciones({ tareaFilter: { tecnicos: tecnicoId } });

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
    const liquidacionesFiltradas = await cargarLiquidaciones({ tareaFilter: CON_TECNICO });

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

    // Acotar en MongoDB por mes y técnico
    const tareaFilter = { ...CON_TECNICO };
    if (mes) {
      const mesEscapado = String(mes).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      tareaFilter.fechaEjecucion = { $regex: `^${mesEscapado}` };
    }
    if (tecnico) {
      const ids = await Usuario.find({ nombre: String(tecnico) }).distinct('_id');
      tareaFilter.tecnicos = { $in: ids };
    }

    const liquidaciones = await cargarLiquidaciones({ tareaFilter });

    // El cálculo se atribuye al primer técnico de la tarea
    const filtradasPorMes = tecnico
      ? liquidaciones.filter((l) => l.tarea.tecnicos[0]?.nombre === tecnico)
      : liquidaciones;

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
