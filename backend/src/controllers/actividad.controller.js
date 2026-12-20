const mongoose = require('mongoose');
const ExcelJS = require('exceljs');
const ActividadLog = require('../models/ActividadLog');
const Usuario = require('../models/User');

function buildFilter(query = {}) {
  const filter = {};
  const { categoria, actorId, modulo, accion, soloSensibles, desde, hasta, q } = query;

  if (categoria === 'admin' || categoria === 'tecnico') {
    filter.categoria = categoria;
  }
  if (actorId && mongoose.Types.ObjectId.isValid(actorId)) {
    filter.actor = new mongoose.Types.ObjectId(actorId);
  }
  if (modulo && modulo !== 'all') {
    filter.modulo = modulo;
  }
  if (accion && accion !== 'all') {
    filter.accion = accion;
  }
  if (soloSensibles === 'true' || soloSensibles === true) {
    filter.sensible = true;
  }
  if (desde || hasta) {
    filter.createdAt = {};
    if (desde) {
      const d = new Date(`${desde}T00:00:00.000-03:00`);
      if (!Number.isNaN(d.getTime())) filter.createdAt.$gte = d;
    }
    if (hasta) {
      const h = new Date(`${hasta}T23:59:59.999-03:00`);
      if (!Number.isNaN(h.getTime())) filter.createdAt.$lte = h;
    }
    if (Object.keys(filter.createdAt).length === 0) delete filter.createdAt;
  }
  if (q && String(q).trim()) {
    const escaped = String(q)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(escaped, 'i');
    filter.$or = [{ resumen: rx }, { entidadLabel: rx }, { actorNombre: rx }];
  }
  return filter;
}

/**
 * GET /api/actividad
 * Exclusivo Super Admin: historial paginado + resumen simplificado por actor.
 */
exports.getActividad = async (req, res) => {
  try {
    const filter = buildFilter(req.query);
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(10, parseInt(req.query.limit, 10) || 30));
    const skip = (page - 1) * limit;

    const [items, total, sensiblesCount, resumenAgg] = await Promise.all([
      ActividadLog.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      ActividadLog.countDocuments(filter),
      ActividadLog.countDocuments({ ...filter, sensible: true }),
      ActividadLog.aggregate([
        { $match: filter },
        {
          $group: {
            _id: '$actor',
            nombre: { $first: '$actorNombre' },
            rol: { $first: '$actorRol' },
            totalAcciones: { $sum: 1 },
            sensibles: { $sum: { $cond: ['$sensible', 1, 0] } },
            creadas: {
              $sum: {
                $cond: [{ $and: [{ $eq: ['$modulo', 'tarea'] }, { $eq: ['$accion', 'crear'] }] }, 1, 0],
              },
            },
            cambiosEstado: {
              $sum: { $cond: [{ $eq: ['$accion', 'cambio_estado'] }, 1, 0] },
            },
            resolucionesSeguro: {
              $sum: { $cond: [{ $eq: ['$accion', 'resolver_seguro'] }, 1, 0] },
            },
            informesCargados: {
              $sum: {
                $cond: [{ $in: ['$accion', ['cargar_informe', 'cargar_material_real']] }, 1, 0],
              },
            },
            avisosCreados: {
              $sum: { $cond: [{ $eq: ['$accion', 'crear_aviso'] }, 1, 0] },
            },
            ultimaActividad: { $max: '$createdAt' },
          },
        },
        { $sort: { totalAcciones: -1 } },
      ]),
    ]);

    // Lista de actores disponibles para el filtro según categoría
    const rolFilter =
      req.query.categoria === 'tecnico'
        ? { rol: 'usuario' }
        : req.query.categoria === 'admin'
        ? { rol: { $in: ['admin', 'super_admin'] } }
        : { rol: { $in: ['admin', 'super_admin', 'usuario'] } };

    const actores = await Usuario.find(rolFilter)
      .select('_id nombre email rol')
      .sort({ nombre: 1 })
      .lean();

    res.json({
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      totales: {
        total,
        sensibles: sensiblesCount,
        actoresActivos: resumenAgg.length,
      },
      resumenPorActor: resumenAgg,
      actores,
    });
  } catch (err) {
    console.error('Error al obtener actividad:', err);
    res.status(500).json({ message: 'Error al obtener historial de supervisión' });
  }
};

/**
 * GET /api/actividad/export
 * Exporta el historial filtrado a Excel (.xlsx).
 */
exports.exportActividadExcel = async (req, res) => {
  try {
    const filter = buildFilter(req.query);
    const rows = await ActividadLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(2000)
      .lean();

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Supervision');
    ws.columns = [
      { header: 'Fecha y Hora', key: 'fecha', width: 20 },
      { header: 'Usuario', key: 'usuario', width: 24 },
      { header: 'Rol', key: 'rol', width: 14 },
      { header: 'Módulo', key: 'modulo', width: 14 },
      { header: 'Acción', key: 'accion', width: 20 },
      { header: 'Sensible', key: 'sensible', width: 10 },
      { header: 'Entidad', key: 'entidad', width: 32 },
      { header: 'Resumen', key: 'resumen', width: 52 },
    ];

    ws.getRow(1).font = { bold: true };

    for (const r of rows) {
      ws.addRow({
        fecha: new Date(r.createdAt).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' }),
        usuario: r.actorNombre || '',
        rol: r.actorRol || '',
        modulo: r.modulo || '',
        accion: r.accion || '',
        sensible: r.sensible ? 'Sí' : 'No',
        entidad: r.entidadLabel || '',
        resumen: r.resumen || '',
      });
    }

    const cat = req.query.categoria || 'todos';
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="supervision-${cat}-${new Date().toISOString().slice(0, 10)}.xlsx"`
    );
    await wb.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error('Error exportando actividad:', err);
    res.status(500).json({ message: 'Error al exportar historial' });
  }
};
