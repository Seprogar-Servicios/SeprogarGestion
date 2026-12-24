const Tarea = require('../models/Tarea');
const TareaLiquidacion = require('../models/TareaLiquidacion');
const Usuario = require('../models/User');
const { getEspecialidadesMap, getProveedoresMap } = require('./catalogCache');
const { completarLiquidacion } = require('./liquidacionCalculo');

const CON_TECNICO = { tecnicos: { $exists: true, $ne: [] } };

/**
 * Carga liquidaciones con su tarea y técnicos filtrando en MongoDB, sin populates anidados.
 * Excluye las liquidaciones cuya tarea no existe, está archivada o no cumple `tareaFilter`.
 *
 * @param {object} tareaFilter     condición sobre la tarea
 * @param {string} tareaSelect     campos de la tarea (siempre se agrega `tecnicos`)
 * @param {string} tecnicoSelect   campos de cada técnico
 * @param {boolean} conEspecialidad reemplaza el id de especialidad del técnico por { _id, nombre }
 * @param {boolean} conProveedor    reemplaza el id de proveedor de la tarea por { _id, nombre }
 */
async function cargarLiquidaciones({
  tareaFilter = {},
  tareaSelect = 'numero fechaEjecucion cliente',
  tecnicoSelect = 'nombre email porcentajeTecnico',
  conEspecialidad = false,
  conProveedor = false,
} = {}) {
  const tareas = await Tarea.find(tareaFilter).select(`${tareaSelect} tecnicos`).lean();
  if (tareas.length === 0) return [];

  const tecnicoIds = new Set();
  for (const t of tareas) {
    for (const id of t.tecnicos || []) {
      if (id) tecnicoIds.add(String(id));
    }
  }

  const [liquidaciones, tecnicos, espMap, provMap] = await Promise.all([
    TareaLiquidacion.find({ tarea: { $in: tareas.map((t) => t._id) } })
      .sort({ _id: 1 })
      .lean(),
    Usuario.find({ _id: { $in: [...tecnicoIds] } })
      .select(tecnicoSelect)
      .lean(),
    conEspecialidad ? getEspecialidadesMap() : null,
    conProveedor ? getProveedoresMap() : null,
  ]);

  // .lean() no aplica los defaults del schema: se completan los que usan las pantallas.
  const tecnicoMap = new Map();
  for (const u of tecnicos) {
    const tecnico = { ...u };
    if (tecnico.porcentajeTecnico === undefined) tecnico.porcentajeTecnico = 0.7;
    if (espMap && u.especialidad) {
      tecnico.especialidad = espMap.get(String(u.especialidad)) || null;
    }
    tecnicoMap.set(String(u._id), tecnico);
  }

  const tareaMap = new Map();
  for (const t of tareas) {
    const tarea = {
      ...t,
      tecnicos: (t.tecnicos || []).map((id) => tecnicoMap.get(String(id))).filter(Boolean),
    };
    if (provMap && t.proveedor) {
      tarea.proveedor = provMap.get(String(t.proveedor)) || null;
    }
    tareaMap.set(String(t._id), tarea);
  }

  const resultado = [];
  for (const l of liquidaciones) {
    const tarea = tareaMap.get(String(l.tarea));
    if (tarea) resultado.push(completarLiquidacion({ ...l, tarea }));
  }
  return resultado;
}

module.exports = { cargarLiquidaciones, CON_TECNICO };
