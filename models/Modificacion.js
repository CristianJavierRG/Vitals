const mongoose = require('mongoose');

const ModificacionSchema = new mongoose.Schema(
  {
    cita: { type: String, required: true },
    fecha_modificacion: { type: String, default: () => new Date().toISOString() },
    nueva_fecha: { type: String, required: true },
    nueva_hora: { type: String, required: true },
    motivo: { type: String, required: true, trim: true, maxlength: 500 },
    usuario: { type: String, required: true },
    estado: {
      type: String,
      enum: ['pendiente', 'aprobada', 'rechazada'],
      default: 'pendiente',
      required: true,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model('Modificacion', ModificacionSchema);