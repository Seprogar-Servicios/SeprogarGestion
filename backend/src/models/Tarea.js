const mongoose = require('mongoose');
const softArchivePlugin = require('../utils/softArchivePlugin');

// Schema para materiales asociados a una tarea
const materialTareaSchema = new mongoose.Schema({
  material: { type: mongoose.Schema.Types.ObjectId, ref: 'Material' }, // Referencia opcional a material existente
  // Datos del material (pueden ser de un material existente o manual)
  nombre: { type: String, required: true },
  descripcion: { type: String, default: '' },
  cantidad: { type: Number, required: true, default: 1 },
  unidad: { type: String, default: 'un' },
  precio: { type: Number, required: true, default: 0 },
  // Origen del material (stock o excedente)
  origen: { type: String, enum: ['stock', 'excedente'], default: 'excedente' },
  // Quién agregó el material
  agregadoPor: { type: String, enum: ['admin', 'tecnico'], required: true },
  tecnico: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario' }, // Técnico que lo agregó
  // Comprobante (para materiales agregados por técnico)
  comprobante: {
    filename: { type: String },
    originalName: { type: String },
    path: { type: String },
    mimetype: { type: String },
    size: { type: Number },
    uploadDate: { type: Date }
  },
  // Estado de validación del comprobante
  estadoValidacion: { type: String, enum: ['pendiente', 'aprobado', 'rechazado'], default: 'pendiente' },
  observaciones: { type: String, default: '' },
  fechaValidacion: { type: Date },
  validadoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario' },
}, { timestamps: true });

const tareaSchema = new mongoose.Schema({
  numero: { type: String, required: true, unique: true },
  titulo: { type: String, required: true },
  descripcion: { type: String, default: '' },
  estado: { type: String, enum: ['pendiente', 'en progreso', 'completada', 'cancelada'], default: 'pendiente' },
  tecnicos: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Usuario' }],
  fechaCreacion: { type: Date, default: Date.now },
  fechaModificacion: { type: Date, default: Date.now },
  // Cambiamos el tipo a String para evitar problemas de zona horaria
  // Esto nos permite almacenar fechas en formato YYYY-MM-DD sin conversión automática a UTC
  fechaEjecucion: { type: String },
  franja_horaria: { type: String, default: '' },
  creadoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario' },
  cliente: { type: String, default: '' },
  /**
   * Cuenta comercial normalizada (opcional).
   * No afecta tareas existentes; Analytics también infiere desde `cliente`.
   */
  cuentaCliente: {
    type: String,
    enum: ['', 'IKE', 'VAITTY', 'MDO', 'Particular', 'Consorcio', 'Otro'],
    default: '',
  },
  /** Se setea al pasar a completada; opcional en históricos */
  fechaCompletado: { type: Date, default: null },
  numeroTitular: { type: String, default: '' },
  direccion: { type: String, default: '' },
  /** Datos de acceso / piso / depto (no se geocodifica). Opcional. */
  direccionExtra: { type: String, default: '' },
  /** Referencia entre calles. Opcional. */
  entreCalles: { type: String, default: '' },
  /** Especialidad requerida para la tarea (opcional; no rompe históricas). */
  especialidad: { type: mongoose.Schema.Types.ObjectId, ref: 'Especialidad', default: null },
  /** Proveedor del catálogo ABM (opcional; no rompe históricas). */
  proveedor: { type: mongoose.Schema.Types.ObjectId, ref: 'Proveedor', default: null },
  /** Marca VIP (opcional; default false — no afecta tareas existentes). */
  vip: { type: Boolean, default: false },
  // Ubicación en mapa (puede ser pin en vivo gps/tecnico o dirección)
  ubicacionMapa: {
    lat: { type: Number },
    lng: { type: Number },
    fuente: { type: String, enum: ['gps', 'direccion', 'tecnico'] },
    actualizadoAt: { type: Date },
  },
  /**
   * Coords fijas de la dirección (autocomplete). No se pisan con GPS en vivo.
   * WhatsApp / Maps del técnico siempre preferir este punto.
   */
  ubicacionDireccion: {
    lat: { type: Number },
    lng: { type: Number },
    actualizadoAt: { type: Date },
  },
  // Nuevos campos para integración con WhatsApp
  origen: {
    type: String,
    enum: ['whatsapp', 'sistema', 'web'],
    default: 'sistema'
  },
  grupoOrigen: { type: String, default: '' },  // Nombre del grupo de WhatsApp de origen
  mensajeOriginal: { type: String, default: '' }, // Mensaje original de WhatsApp
  fechaRecepcion: { type: Date }, // Fecha de recepción del mensaje
  // Materiales asociados a la tarea
  materialesTarea: [materialTareaSchema],
  // Tipo de resolución con el seguro (opcional; solo gestionado por admin/super_admin)
  tipoResolucion: {
    type: String,
    enum: ['', 'por_seguro', 'visita'],
    default: '',
  },
  // Informe de evidencia y presupuesto cargado por el técnico (editable por admin para enviar al seguro)
  informeSeguro: {
    descripcionTrabajo: { type: String, default: '' },
    manoObra: { type: Number, default: 0 },
    materiales: { type: Number, default: 0 },
    presupuesto: { type: Number, default: 0 },
    cobertura: { type: Number, default: 0 },
    excedente: { type: Number, default: 0 },
    materialReal: { type: Number, default: 0 },
    comprobanteMaterialReal: {
      filename: { type: String, default: '' },
      originalName: { type: String, default: '' },
      path: { type: String, default: '' },
      mimetype: { type: String, default: '' },
      size: { type: Number, default: 0 },
      uploadedAt: { type: Date, default: null },
      uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null },
    },
    montoVisita: { type: Number, default: 0 },
    estadoAprobacion: {
      type: String,
      enum: ['', 'en_espera', 'aceptado_seguro', 'visita'],
      default: '',
    },
    observacionesSeguro: { type: String, default: '' },
    fotos: [
      {
        filename: { type: String, required: true },
        originalName: { type: String, default: '' },
        path: { type: String, required: true },
        mimetype: { type: String, default: 'image/jpeg' },
        size: { type: Number, default: 0 },
        uploadedAt: { type: Date, default: Date.now },
        uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario' },
      },
    ],
    actualizadoAt: { type: Date, default: null },
    actualizadoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null },
  },
  // Deduplicación de alertas push automáticas (solo admin/super_admin)
  alertasEnviadas: {
    retrasoInicioAt: { type: Date, default: null },
    franjaVencidaAt: { type: Date, default: null },
    sinTecnico1DiaAt: { type: Date, default: null },
  },
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

tareaSchema.index({ estado: 1 });
tareaSchema.index({ fechaEjecucion: 1 });
tareaSchema.index({ tecnicos: 1 });
tareaSchema.index({ cuentaCliente: 1 });
tareaSchema.index({ cliente: 1 });
tareaSchema.index({ fechaCompletado: 1 });
// Consultas de análisis / calendario (estado + fechas)
tareaSchema.index({ estado: 1, fechaEjecucion: 1 });
tareaSchema.index({ estado: 1, fechaCompletado: 1 });
tareaSchema.index({ tecnicos: 1, fechaEjecucion: 1 });
tareaSchema.index({ cuentaCliente: 1, estado: 1 });
// Índices compuestos con archivada (softArchivePlugin filtra siempre archivada: { $ne: true })
tareaSchema.index({ archivada: 1, fechaEjecucion: 1 });
tareaSchema.index({ archivada: 1, estado: 1, fechaEjecucion: 1 });
tareaSchema.index({ archivada: 1, tecnicos: 1, fechaEjecucion: 1 });

tareaSchema.pre('save', function(next) {
  this.fechaModificacion = new Date();
  next();
});

// Middleware post-save para auto-crear liquidación
tareaSchema.post('save', async function(doc) {
  try {
    const TareaLiquidacion = mongoose.model('TareaLiquidacion');

    // Verificar si ya existe liquidación para esta tarea
    const existing = await TareaLiquidacion.findOne({ tarea: doc._id });

    if (!existing) {
      await TareaLiquidacion.create({ tarea: doc._id });
    }
  } catch (error) {
    console.error('Error creando liquidación automática:', error);
    // No romper el flujo de la tarea si falla la creación de liquidación
  }
});

tareaSchema.plugin(softArchivePlugin);

module.exports = mongoose.model('Tarea', tareaSchema);
