const mongoose = require('mongoose');
const softArchivePlugin = require('../utils/softArchivePlugin');
const { CAMPOS_CALCULADOS, calcularLiquidacion } = require('../utils/liquidacionCalculo');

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

// Virtuals para cálculos financieros (fórmulas en utils/liquidacionCalculo.js)
for (const campo of CAMPOS_CALCULADOS) {
  tareaLiquidacionSchema.virtual(campo).get(function() {
    return calcularLiquidacion(this)[campo];
  });
}

tareaLiquidacionSchema.plugin(softArchivePlugin);

module.exports = mongoose.model('TareaLiquidacion', tareaLiquidacionSchema);
