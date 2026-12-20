const mongoose = require('mongoose');

const gastoEmpresaSchema = new mongoose.Schema(
  {
    /** Mes al que corresponde el gasto (YYYY-MM) */
    mes: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}$/,
      index: true,
    },
    concepto: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    categoria: {
      type: String,
      default: 'General',
      trim: true,
      maxlength: 80,
    },
    monto: {
      type: Number,
      required: true,
      min: 0,
    },
    fecha: {
      type: String,
      default: '',
    },
    observaciones: {
      type: String,
      default: '',
      maxlength: 500,
    },
    creadoPor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Usuario',
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('GastoEmpresa', gastoEmpresaSchema);
