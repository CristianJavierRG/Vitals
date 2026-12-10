const mongoose = require("mongoose");

const HistorialCitaSchema = new mongoose.Schema({
    cita: String,
    fecha: String,
    diagnostico: String,
    tratamiento: String,
    observaciones: String
});

module.exports = mongoose.model(
    "Historial_cita",
    HistorialCitaSchema
);