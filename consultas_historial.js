const mongoose = require("mongoose");
const { connectDB } = require("./coneccion");
const Cita = require("./models/Cita");

async function main() {
  try {
    await connectDB();

    // find(): devuelve una lista de documentos (máximo 5 para la evidencia).
    const registros = await Cita.find({})
      .select("_id id_ fecha hora motivo paciente medico estado")
      .limit(5)
      .lean();

    console.log("find():", registros);

    if (registros.length > 0) {
      const ejemplo = registros[0];

      // findOne(): devuelve el primer documento que coincide, o null.
      const registroUnico = await Cita.findOne({
        id_: ejemplo.id_
      })
        .select("_id id_ fecha hora motivo paciente medico estado")
        .lean();

      console.log("findOne():", registroUnico);

      // findById(): busca usando el _id de MongoDB.
      const registroPorId = await Cita.findById(ejemplo._id)
        .select("_id id_ fecha hora motivo paciente medico estado")
        .lean();

      console.log("findById():", registroPorId);
    } else {
      console.log("No hay registros en la colección Citas para demostrar findOne() y findById().");
    }
  } catch (error) {
    console.error("Error consultando MongoDB Atlas:", error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

main();