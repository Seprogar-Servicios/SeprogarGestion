const mongoose = require('mongoose');

/**
 * Avisos internos y notificaciones de flujo de tareas.
 * - `audiencia: 'admins'` → visible para admin y super_admin.
 * - `audiencia: 'usuario'` → visible para los usuarios en `destinatarios` (y también para admin/super_admin).
 */
const avisoSchema = new mongoose.Schema(
  {
    titulo: { type: String, required: true, trim: true, maxlength: 140 },
    mensaje: { type: String, required: true, trim: true, maxlength: 1000 },
    tipo: {
      type: String,
      enum: ['manual', 'presupuesto_cargado', 'seguro_aprobado', 'seguro_visita', 'tarea_cancelada', 'consorcio', 'sistema'],
      default: 'manual',
    },
    prioridad: {
      type: String,
      enum: ['normal', 'alta', 'urgente'],
      default: 'normal',
    },
    audiencia: {
      type: String,
      enum: ['admins', 'usuario', 'todos'],
      default: 'admins',
    },
    destinatarios: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Usuario' }],
    leidoPor: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Usuario' }],
    tareaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tarea', default: null },
    url: { type: String, default: '' },
    duracionValor: { type: Number, required: true, min: 1 },
    duracionUnidad: { type: String, enum: ['horas', 'dias'], required: true },
    venceAt: { type: Date, required: true, index: true },
    creadoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null },
  },
  { timestamps: true }
);

avisoSchema.index({ audiencia: 1, venceAt: -1, createdAt: -1 });
avisoSchema.index({ destinatarios: 1, venceAt: -1, createdAt: -1 });

module.exports = mongoose.model('Aviso', avisoSchema);
