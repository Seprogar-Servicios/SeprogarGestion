const mongoose = require('mongoose');

const cambioSchema = new mongoose.Schema(
  {
    campo: { type: String, required: true },
    antes: { type: mongoose.Schema.Types.Mixed, default: null },
    despues: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { _id: false }
);

const actividadLogSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actorNombre: { type: String, default: '' },
    actorRol: {
      type: String,
      enum: ['super_admin', 'admin', 'usuario', 'adminConsorcio'],
      required: true,
    },
    /** 'admin' para admin/super_admin, 'tecnico' para rol usuario */
    categoria: {
      type: String,
      enum: ['admin', 'tecnico'],
      required: true,
    },
    modulo: {
      type: String,
      enum: ['tarea', 'seguro', 'liquidacion', 'aviso', 'usuario', 'gasto', 'pago'],
      required: true,
    },
    accion: { type: String, required: true },
    sensible: { type: Boolean, default: false },
    entidadId: { type: String, default: '' },
    entidadLabel: { type: String, default: '' },
    resumen: { type: String, required: true },
    cambios: { type: [cambioSchema], default: [] },
  },
  { timestamps: true }
);

actividadLogSchema.index({ categoria: 1, createdAt: -1 });
actividadLogSchema.index({ actor: 1, createdAt: -1 });
actividadLogSchema.index({ modulo: 1, createdAt: -1 });
actividadLogSchema.index({ sensible: 1, createdAt: -1 });
actividadLogSchema.index({ modulo: 1, entidadId: 1, createdAt: -1 });

module.exports = mongoose.model('ActividadLog', actividadLogSchema);
