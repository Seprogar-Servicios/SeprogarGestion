const mongoose = require('mongoose');

const tareaConsorcioSchema = new mongoose.Schema({
  // Campos base (iguales a Tarea)
  numero: { type: String, required: true, unique: true },
  titulo: { type: String, required: true },
  descripcion: { type: String, default: '' },
  estado: { 
    type: String, 
    enum: [
      'presupuesto',    // Estado inicial cuando Admin crea tarea
      'confirmado',     // Cuando AdminConsorcio acepta presupuesto
      'pendiente',      // Estado tradicional para asignación
      'en_progreso',    // Estado tradicional
      'completada',     // Estado tradicional
      'cancelada',      // Estado tradicional
      'PENDIENTE_PAGO', // Esperando comprobante
      'FACTURADO',     // Comprobante validado, factura generada
      'PAGADO'         // Pago confirmado
    ], 
    default: 'presupuesto' 
  },
  tecnicos: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Usuario' }],
  fechaCreacion: { type: Date, default: Date.now },
  fechaModificacion: { type: Date, default: Date.now },
  fechaEjecucion: { type: String },
  franja_horaria: { type: String, default: '' },
  creadoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario' },
  cliente: { type: String, default: '' },
  numeroTitular: { type: String, default: '' },
  direccion: { type: String, default: '' },
  
  // Campos de integración con WhatsApp
  origen: { 
    type: String, 
    enum: ['whatsapp', 'sistema', 'web'], 
    default: 'sistema' 
  },
  grupoOrigen: { type: String, default: '' },
  mensajeOriginal: { type: String, default: '' },
  fechaRecepcion: { type: Date },
  
  // Presupuesto vigente (UI: "Presupuesto"; analytics sigue usando precio)
  precio: { 
    type: Number, 
    required: true,
    min: 0,
    default: 0
  },
  presupuestoOrigen: {
    type: String,
    enum: ['manual', 'desglose'],
    default: 'manual',
  },
  presupuestoAceptadoAt: { type: Date },
  presupuestoVersion: { type: Number, default: 1, min: 1 },

  /** Notas internas solo admin / super_admin. */
  observacionesInternas: { type: String, default: '', trim: true },

  desgloseTrabajos: [{
    descripcion: { type: String, required: true, trim: true },
    tecnicos: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Usuario' }],
    terciarizado: { type: Boolean, default: false },
    empresaTerciarizada: { type: String, default: '', trim: true },
    ubicacion: { type: String, default: '', trim: true },
    cantidad: { type: Number, min: 0, default: undefined },
    importe: { type: Number, required: true, min: 0, default: 0 },
    observaciones: { type: String, default: '', trim: true },
    orden: { type: Number, default: 0 },
  }],
  desgloseGastos: [{
    tipo: {
      type: String,
      enum: ['material', 'repuesto', 'insumo', 'traslado', 'otro'],
      default: 'otro',
    },
    descripcion: { type: String, required: true, trim: true },
    cantidad: { type: Number, min: 0, default: undefined },
    importe: { type: Number, required: true, min: 0, default: 0 },
    observaciones: { type: String, default: '', trim: true },
    orden: { type: Number, default: 0 },
  }],

  /** Adelantos / cobros parciales (solo admin/super_admin). */
  adelantos: [{
    concepto: { type: String, required: true, trim: true },
    importe: { type: Number, required: true, min: 0, default: 0 },
    fecha: { type: String, default: '' },
    observaciones: { type: String, default: '', trim: true },
    orden: { type: Number, default: 0 },
  }],

  fotos: [{
    filename: { type: String, required: true },
    originalName: { type: String, required: true },
    path: { type: String, required: true },
    mimetype: { type: String, required: true },
    size: { type: Number, required: true },
    uploadDate: { type: Date, default: Date.now }
  }],
  comprobantePago: {
    filename: { type: String },
    originalName: { type: String },
    path: { type: String },
    mimetype: { type: String },
    size: { type: Number },
    uploadDate: { type: Date },
    importe: { type: Number, default: 0 },
    observaciones: { type: String, default: '' },
    estadoValidacion: {
      type: String,
      enum: ['pendiente', 'aprobado', 'rechazado'],
      default: 'pendiente'
    },
    fechaValidacion: { type: Date },
    validadoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario' }
  },
  /** Comprobantes de adelanto / pagos parciales cargados por AdminConsorcio (no cierran la tarea). */
  comprobantesAdelanto: [{
    filename: { type: String, required: true },
    originalName: { type: String, default: '' },
    path: { type: String, required: true },
    mimetype: { type: String, default: '' },
    size: { type: Number, default: 0 },
    uploadDate: { type: Date, default: Date.now },
    importe: { type: Number, default: 0 },
    observaciones: { type: String, default: '' },
    estadoValidacion: {
      type: String,
      enum: ['pendiente', 'aprobado', 'rechazado'],
      default: 'pendiente'
    },
  }],
  administradorConsorcio: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Usuario', 
    required: true 
  },
  
  // Campos de trazabilidad
  historialEstados: [{
    estado: { type: String, required: true },
    fecha: { type: Date, default: Date.now },
    usuario: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario' },
    observaciones: { type: String, default: '' }
  }]
}, { 
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Índices para mejor rendimiento
// numero ya es unique en el campo
tareaConsorcioSchema.index({ administradorConsorcio: 1 });
tareaConsorcioSchema.index({ estado: 1 });
tareaConsorcioSchema.index({ creadoPor: 1 });
tareaConsorcioSchema.index({ fechaCreacion: -1 });
tareaConsorcioSchema.index({ fechaEjecucion: 1 });
tareaConsorcioSchema.index({ estado: 1, fechaCreacion: -1 });
tareaConsorcioSchema.index({ administradorConsorcio: 1, estado: 1 });
tareaConsorcioSchema.index({ estado: 1, fechaEjecucion: 1 });

// Middleware para actualizar fechaModificacion
tareaConsorcioSchema.pre('save', function(next) {
  this.fechaModificacion = new Date();
  next();
});

// Middleware para registrar cambios de estado (si el controller no lo hizo ya)
tareaConsorcioSchema.pre('save', function(next) {
  if (this.isModified('estado') && !this.isNew && !this.$locals?.skipEstadoHistorial) {
    const last = Array.isArray(this.historialEstados) && this.historialEstados.length
      ? this.historialEstados[this.historialEstados.length - 1]
      : null;
    // Evitar duplicar si el controller ya empujó la misma transición
    if (!last || last.estado !== this.estado) {
      this.historialEstados.push({
        estado: this.estado,
        fecha: new Date(),
        usuario: this.$locals?.historialUsuario || this.creadoPor,
        observaciones: this.$locals?.historialObservaciones || '',
      });
    }
  }
  next();
});

// Virtuals para facilitar consultas
tareaConsorcioSchema.virtual('tieneComprobante').get(function() {
  return this.comprobantePago && this.comprobantePago.filename;
});

tareaConsorcioSchema.virtual('cantidadFotos').get(function() {
  return this.fotos ? this.fotos.length : 0;
});

tareaConsorcioSchema.virtual('esEstadoFinal').get(function() {
  return ['PAGADO', 'cancelada'].includes(this.estado);
});

module.exports = mongoose.model('TareaConsorcio', tareaConsorcioSchema);
