const mongoose = require('mongoose');
const softArchivePlugin = require('../utils/softArchivePlugin');

const tareaLiquidacionSchema = new mongoose.Schema({
  tarea: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Tarea',
    required: true,
    unique: true
  },
  manoObra: { type: Number, default: 0 },
  materiales: { type: Number, default: 0 },
  cobertura: { type: Number, default: 0 },
  excedente: { type: Number, default: 0 },
  materialReal: { type: Number, default: 0 },
  boletasMateriales: { type: Number, default: 0 },
  observacionesFinancieras: { type: String, default: '' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// tarea ya es unique en el campo — no duplicar índice

// Middleware para calcular automáticamente materiales y excedente desde los materialesTarea
tareaLiquidacionSchema.pre('save', async function(next) {
  try {
    const Tarea = mongoose.model('Tarea');
    const tarea = await Tarea.findById(this.tarea).populate('materialesTarea');

    if (tarea && tarea.materialesTarea) {
      // Calcular materiales: suma de materiales agregados por admin
      const materialesAdmin = tarea.materialesTarea
        .filter(m => m.agregadoPor === 'admin')
        .reduce((sum, m) => sum + (m.cantidad * m.precio), 0);

      // Calcular excedente: suma de materiales agregados por técnico que estén aprobados
      const materialesTecnico = tarea.materialesTarea
        .filter(m => m.agregadoPor === 'tecnico' && m.estadoValidacion === 'aprobado')
        .reduce((sum, m) => sum + (m.cantidad * m.precio), 0);

      // Actualizar campos solo si no están ya establecidos manualmente
      // Esto permite que el admin pueda sobrescribir los valores si es necesario
      if (this.materiales === 0) {
        this.materiales = materialesAdmin;
      }
      if (this.excedente === 0) {
        this.excedente = materialesTecnico;
      }
    }
    next();
  } catch (error) {
    console.error('Error calculando materiales y excedente:', error);
    next();
  }
});

// Virtuals para cálculos financieros
tareaLiquidacionSchema.virtual('totalPresupuesto').get(function() {
  return this.manoObra + this.materiales;
});

tareaLiquidacionSchema.virtual('difExcedente').get(function() {
  return this.excedente - this.materiales;
});

tareaLiquidacionSchema.virtual('gananciaMaterial').get(function() {
  return this.materiales - this.materialReal;
});

tareaLiquidacionSchema.virtual('gananciaTotal').get(function() {
  return this.totalPresupuesto - this.materialReal;
});

tareaLiquidacionSchema.virtual('repartida').get(function() {
  return this.gananciaTotal - this.gananciaMaterial;
});

function porcentajeTecnicoDeLiquidacion(doc) {
  const raw = doc?.tarea?.tecnicos?.[0]?.porcentajeTecnico;
  let porcentaje = raw == null || Number.isNaN(Number(raw)) ? 0.7 : Number(raw);
  // Compat: si alguien guardó 70 en vez de 0.7
  if (porcentaje > 1) porcentaje = porcentaje / 100;
  return Math.min(1, Math.max(0, porcentaje));
}

tareaLiquidacionSchema.virtual('pagoTecnico').get(function() {
  const porcentaje = porcentajeTecnicoDeLiquidacion(this);
  return this.repartida * porcentaje;
});

tareaLiquidacionSchema.virtual('futurgas').get(function() {
  const porcentaje = porcentajeTecnicoDeLiquidacion(this);
  const porcentajeEmpresa = 1 - porcentaje;
  return (this.repartida * porcentajeEmpresa) + this.gananciaMaterial;
});

tareaLiquidacionSchema.virtual('pago15Dias').get(function() {
  return this.cobertura +
         this.excedente -
         this.materialReal -
         this.difExcedente -
         this.futurgas -
         this.gananciaMaterial;
});

tareaLiquidacionSchema.plugin(softArchivePlugin);

module.exports = mongoose.model('TareaLiquidacion', tareaLiquidacionSchema);
