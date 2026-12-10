const mongoose = require("mongoose");

const MedicoSchema = new mongoose.Schema({
    nombre: String,
    especialidad: String,
    cedula: String,
    telefono: String
});

module.exports = mongoose.model(
    "Medico",
    MedicoSchema
);