const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  nombre: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  rol: { type: String, enum: ['super_admin', 'admin', 'usuario', 'adminConsorcio'], required: true },
  /** Super Admin principal creado por defecto: protegido contra cambio de rol o eliminación */
  esSuperAdminPrincipal: { type: Boolean, default: false },
  /** Legacy: primera especialidad (compatibilidad / UI vieja) */
  especialidad: { type: mongoose.Schema.Types.ObjectId, ref: 'Especialidad', default: null },
  /** Especialidades del técnico (recomendación y filtros) */
  especialidades: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Especialidad' }],
  aprobado: { type: Boolean, default: false },
  /** Se incrementa al hacer logout o cambiar/resetear contraseña para revocar tokens previos */
  tokenVersion: { type: Number, default: 0 },
  notificationToken: { type: String, default: null },
  telefono: { type: String, default: null },
  direccion: { type: String, default: null },
  /** Localidad / barrio base del técnico (para recomendaciones de cercanía) */
  localidad: { type: String, default: null },
  /** Punto geocodificado a partir de localidad (o dirección legacy) */
  ubicacionBase: {
    lat: { type: Number },
    lng: { type: Number },
    actualizadoAt: { type: Date },
  },
  porcentajeTecnico: {
    type: Number,
    default: 0.7,
    min: 0,
    max: 1,
    validate: {
      validator: function(v) {
        return v >= 0 && v <= 1;
      },
      message: 'El porcentaje debe estar entre 0 y 1'
    }
  },
  /**
   * Color único del técnico para el calendario (#RRGGBB).
   * Solo aplica a rol usuario (técnico); sparse unique permite null en admins.
   */
  color: {
    type: String,
    default: null,
    validate: {
      validator(v) {
        if (v == null || v === '') return true;
        return /^#[0-9A-Fa-f]{6}$/.test(v);
      },
      message: 'color debe ser hex #RRGGBB',
    },
  },
}, { timestamps: true });

// Índices para mejor rendimiento (email ya es unique en el campo)
userSchema.index({ rol: 1 });
userSchema.index({ aprobado: 1 });
userSchema.index(
  { color: 1 },
  { unique: true, sparse: true, partialFilterExpression: { color: { $type: 'string' } } }
);

// Virtuals para facilitar consultas
userSchema.virtual('esAdminConsorcio').get(function() {
  return this.rol === 'adminConsorcio';
});

userSchema.virtual('esAdmin').get(function() {
  return this.rol === 'admin' || this.rol === 'super_admin';
});

userSchema.virtual('esSuperAdmin').get(function() {
  return this.rol === 'super_admin';
});

userSchema.virtual('esTecnico').get(function() {
  return this.rol === 'usuario';
});

module.exports = mongoose.model('Usuario', userSchema);
