const TareaLiquidacion = require('../models/TareaLiquidacion');
const GastoEmpresa = require('../models/GastoEmpresa');
const { registrarActividad } = require('../utils/actividadLogger');

/**
 * GET /api/informe-maestro/resumen?mes=YYYY-MM
 * Consolida mes a mes igual que INFORME MAESTRO.xlsx:
 *   Ganancia Futurgas - Gastos = Ganancia Neta → 50% Empresa / 25% Facu / 25% Pablo
 * Y para el mes seleccionado devuelve el resumen por técnico (3 columnas del Maestro).
 */
exports.getResumenMaestro = async (req, res) => {
  try {
    const mesSeleccionado = typeof req.query.mes === 'string' && /^\d{4}-\d{2}$/.test(req.query.mes)
      ? req.query.mes
      : null;

    const [liquidaciones, gastos] = await Promise.all([
      TareaLiquidacion.find({}).populate({
        path: 'tarea',
        select: 'numero fechaEjecucion cliente tecnicos',
        populate: { path: 'tecnicos', select: 'nombre porcentajeTecnico' },
      }),
      GastoEmpresa.find({}).lean(),
    ]);

    const mesesMap = {};
    const ensureMes = (mes) => {
      if (!mesesMap[mes]) {
        mesesMap[mes] = {
          mes,
          gananciaFuturgas: 0,
          gastos: 0,
          cantidadTareas: 0,
        };
      }
      return mesesMap[mes];
    };

    const tecnicosMesMap = {};

    for (const l of liquidaciones) {
      if (!l.tarea) continue;
      const obj = l.toObject({ virtuals: true });
      const fecha = String(obj.tarea.fechaEjecucion || '');
      const mes = /^\d{4}-\d{2}/.test(fecha) ? fecha.slice(0, 7) : null;
      if (!mes) continue;

      const entry = ensureMes(mes);
      entry.gananciaFuturgas += Number(obj.gananciaFuturgas || 0);
      entry.cantidadTareas += 1;

      if (!mesSeleccionado || mes === mesSeleccionado) {
        const tecNombre = obj.tarea.tecnicos?.[0]?.nombre || 'Sin técnico';
        if (!tecnicosMesMap[tecNombre]) {
          tecnicosMesMap[tecNombre] = {
            tecnico: tecNombre,
            cantidadTareas: 0,
            gananciaBruta: 0,
            parteSeguroTecnicos: 0,
            gananciaFuturgas: 0,
          };
        }
        tecnicosMesMap[tecNombre].cantidadTareas += 1;
        tecnicosMesMap[tecNombre].gananciaBruta += Number(obj.cobertura || 0);
        tecnicosMesMap[tecNombre].parteSeguroTecnicos += Number(obj.pago15Dias || 0);
        tecnicosMesMap[tecNombre].gananciaFuturgas += Number(obj.gananciaFuturgas || 0);
      }
    }

    for (const g of gastos) {
      if (!g.mes) continue;
      const entry = ensureMes(g.mes);
      entry.gastos += Number(g.monto || 0);
    }

    const meses = Object.values(mesesMap)
      .sort((a, b) => b.mes.localeCompare(a.mes))
      .map((m) => {
        const gananciaNeta = m.gananciaFuturgas - m.gastos;
        return {
          ...m,
          gananciaNeta,
          empresa50: gananciaNeta * 0.5,
          facu25: gananciaNeta * 0.25,
          pablo25: gananciaNeta * 0.25,
        };
      });

    const resumenTecnicos = Object.values(tecnicosMesMap).sort(
      (a, b) => b.gananciaFuturgas - a.gananciaFuturgas
    );

    res.json({
      success: true,
      data: {
        meses,
        resumenTecnicos,
      },
    });
  } catch (err) {
    console.error('Error al generar informe maestro:', err);
    res.status(500).json({ message: 'Error al generar el informe maestro' });
  }
};

exports.getGastos = async (req, res) => {
  try {
    const filter = {};
    if (typeof req.query.mes === 'string' && /^\d{4}-\d{2}$/.test(req.query.mes)) {
      filter.mes = req.query.mes;
    }
    const gastos = await GastoEmpresa.find(filter)
      .populate('creadoPor', 'nombre email')
      .sort({ mes: -1, createdAt: -1 });
    res.json({ success: true, data: gastos });
  } catch (err) {
    res.status(500).json({ message: 'Error al obtener gastos de la empresa' });
  }
};

exports.createGasto = async (req, res) => {
  try {
    const { mes, concepto, categoria, monto, fecha, observaciones } = req.body || {};
    if (!mes || !/^\d{4}-\d{2}$/.test(String(mes))) {
      return res.status(400).json({ message: 'Mes inválido (usar formato YYYY-MM)' });
    }
    if (!concepto || !String(concepto).trim()) {
      return res.status(400).json({ message: 'El concepto es obligatorio' });
    }
    const numMonto = Number(monto);
    if (!Number.isFinite(numMonto) || numMonto < 0) {
      return res.status(400).json({ message: 'El monto debe ser un número mayor o igual a 0' });
    }

    const gasto = await GastoEmpresa.create({
      mes: String(mes),
      concepto: String(concepto).trim(),
      categoria: categoria ? String(categoria).trim() : 'General',
      monto: numMonto,
      fecha: fecha ? String(fecha) : '',
      observaciones: observaciones ? String(observaciones).trim() : '',
      creadoPor: req.user._id,
    });

    registrarActividad({
      req,
      modulo: 'gasto',
      accion: 'crear_gasto',
      sensible: true,
      entidadId: gasto._id,
      entidadLabel: `${gasto.mes} · ${gasto.concepto}`,
      resumen: `Cargó gasto "${gasto.concepto}" por $${Number(gasto.monto || 0).toLocaleString('es-AR')} (${gasto.mes})`,
    });
    res.status(201).json({ success: true, data: gasto });
  } catch (err) {
    res.status(500).json({ message: 'Error al registrar gasto' });
  }
};

exports.deleteGasto = async (req, res) => {
  try {
    const gasto = await GastoEmpresa.findByIdAndDelete(req.params.id);
    if (!gasto) return res.status(404).json({ message: 'Gasto no encontrado' });
    registrarActividad({
      req,
      modulo: 'gasto',
      accion: 'eliminar_gasto',
      sensible: true,
      entidadId: req.params.id,
      entidadLabel: 'Gasto empresa',
      resumen: `Eliminó un gasto de empresa (ID ${req.params.id})`,
    });
    res.json({ success: true, message: 'Gasto eliminado' });
  } catch (err) {
    res.status(500).json({ message: 'Error al eliminar gasto' });
  }
};
