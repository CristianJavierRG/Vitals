const mongoose = require('mongoose');

const CitaSchema = new mongoose.Schema(
  {
    id_: { type: String, trim: true },
    fecha: { type: String, required: true },
    hora: { type: String, required: true },
    motivo: { type: String, required: true, trim: true, maxlength: 500 },
    paciente: { type: String, required: true },
    medico: { type: String, required: true },
    estado: {
      type: String,
      enum: ['pendiente', 'confirmada', 'rechazada', 'cancelada', 'completada'],
      default: 'pendiente',
      required: true,
    },
  },
  { collection: 'Citas', timestamps: true },
);

module.exports = mongoose.model('Cita', CitaSchema);
