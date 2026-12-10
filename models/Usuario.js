const mongoose = require('mongoose');

const UsuarioSchema = new mongoose.Schema(
  {
    correo: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: { type: String, required: true },
    rol: { type: String, enum: ['paciente', 'medico'], required: true },
    perfilId: { type: String, required: true },
  },
  { timestamps: true },
);

UsuarioSchema.index({ rol: 1, perfilId: 1 }, { unique: true });

module.exports = mongoose.model('Usuario', UsuarioSchema);
