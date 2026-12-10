const mongoose = require("mongoose");

const PacienteSchema = new mongoose.Schema({
    nombre: String,
    edad: Number,
    telefono: String,
    correo: String
});

module.exports = mongoose.model(
    "Paciente",
    PacienteSchema
);