const crypto = require('node:crypto');
const express = require('express');
const mongoose = require('mongoose');
const Cita = require('../models/Cita');
const Medico = require('../models/Medico');
const Modificacion = require('../models/Modificacion');
const Paciente = require('../models/Paciente');

const router = express.Router();
const activeStates = ['pendiente', 'confirmada'];
let requireAuthMiddleware;
let requireRoleFunction;

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function requiredText(value, label, maxLength = 500) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    fail(400, `${label} es obligatorio y no debe exceder ${maxLength} caracteres.`);
  }
  return value.trim();
}

function appointmentDateTime(fecha, hora) {
  const dateParts = typeof fecha === 'string' ? fecha.match(/^(\d{4})-(\d{2})-(\d{2})$/) : null;
  const timeParts = typeof hora === 'string' ? hora.match(/^([01]\d|2[0-3]):([0-5]\d)$/) : null;
  if (!dateParts || !timeParts || !['00', '30'].includes(timeParts[2])) {
    fail(400, 'Selecciona una fecha y una hora válidas en intervalos de 30 minutos.');
  }
  const date = new Date(`${fecha}T${hora}:00`);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== Number(dateParts[1]) ||
    date.getMonth() + 1 !== Number(dateParts[2]) ||
    date.getDate() !== Number(dateParts[3])
  ) {
    fail(400, 'La fecha seleccionada no es válida.');
  }
  if (date <= new Date()) fail(400, 'La cita debe programarse para una fecha y hora futuras.');
}

function timeInMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function overlaps(firstTime, secondTime) {
  const validTime = (time) =>
    typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
  if (!validTime(firstTime) || !validTime(secondTime)) return false;
  const firstStart = timeInMinutes(firstTime);
  const secondStart = timeInMinutes(secondTime);
  return firstStart < secondStart + 30 && secondStart < firstStart + 30;
}

async function ensureSlotAvailable(medicoId, fecha, hora, excludedCitaId) {
  const citas = await Cita.find({
    medico: String(medicoId),
    fecha,
    estado: { $nin: ['rechazada', 'cancelada', 'completada'] },
    ...(excludedCitaId ? { _id: { $ne: excludedCitaId } } : {}),
  })
    .select('hora')
    .lean();

  if (citas.some((cita) => overlaps(hora, cita.hora))) {
    fail(409, 'Ese horario ya está ocupado. Elige otro horario.');
  }

  const pendingChanges = await Modificacion.find({
    nueva_fecha: fecha,
    estado: 'pendiente',
    ...(excludedCitaId ? { cita: { $ne: String(excludedCitaId) } } : {}),
  })
    .select('cita nueva_hora')
    .lean();
  if (pendingChanges.length === 0) return;

  const refs = pendingChanges.map((change) => change.cita);
  const validIds = refs.filter((id) => mongoose.isValidObjectId(id));
  const logicalIds = refs.filter((id) => !mongoose.isValidObjectId(id));
  const [byMongoId, byLogicalId] = await Promise.all([
    validIds.length
      ? Cita.find({ _id: { $in: validIds }, medico: String(medicoId) }).select('_id').lean()
      : [],
    logicalIds.length
      ? Cita.find({ id_: { $in: logicalIds }, medico: String(medicoId) }).select('_id').lean()
      : [],
  ]);
  const appointmentIds = new Set([...byMongoId, ...byLogicalId].map((cita) => String(cita._id)));
  if (
    pendingChanges.some(
      (change) => appointmentIds.has(String(change.cita)) && overlaps(hora, change.nueva_hora),
    )
  ) {
    fail(409, 'Ese horario está solicitado por otro paciente.');
  }
}

function profileIds(citas, key) {
  return [...new Set(citas.map((cita) => cita[key]).filter((id) => mongoose.isValidObjectId(id)))];
}

async function serializeCitas(citas) {
  if (citas.length === 0) return [];
  const [pacientes, medicos] = await Promise.all([
    Paciente.find({ _id: { $in: profileIds(citas, 'paciente') } })
      .select('nombre correo telefono')
      .lean(),
    Medico.find({ _id: { $in: profileIds(citas, 'medico') } })
      .select('nombre especialidad')
      .lean(),
  ]);
  const pacienteById = new Map(pacientes.map((profile) => [String(profile._id), profile]));
  const medicoById = new Map(medicos.map((profile) => [String(profile._id), profile]));
  return citas.map((cita) => ({
    ...cita,
    estado: cita.estado || 'pendiente',
    paciente: pacienteById.get(String(cita.paciente)) || { nombre: String(cita.paciente || '') },
    medico: medicoById.get(String(cita.medico)) || { nombre: String(cita.medico || '') },
  }));
}

function citaReferences(cita) {
  return [String(cita._id), cita.id_].filter(Boolean);
}

async function findOwnedCita(id, user, role) {
  if (!mongoose.isObjectIdOrHexString(id)) fail(400, 'El identificador no es válido.');
  const field = role === 'medico' ? 'medico' : 'paciente';
  return Cita.findOne({ _id: id, [field]: String(user.perfilId) });
}

router.use((request, response, next) => {
  if (!requireAuthMiddleware || !requireRoleFunction) {
    next(new Error('El router de citas no fue configurado.'));
    return;
  }
  request.requireRole = requireRoleFunction;
  requireAuthMiddleware(request, response, next);
});

router.get('/citas', async (request, response) => {
  const { user } = request;
  const field = user.rol === 'medico' ? 'medico' : 'paciente';
  const citas = await Cita.find({ [field]: String(user.perfilId) })
    .select('_id id_ fecha hora motivo paciente medico estado')
    .sort({ fecha: 1, hora: 1 })
    .lean();
  response.json({ citas: await serializeCitas(citas) });
});

router.get('/citas/:id', async (request, response) => {
  const { user } = request;
  const cita = await findOwnedCita(request.params.id, user, user.rol);
  if (!cita) fail(404, 'Cita no encontrada.');
  response.json({ cita: (await serializeCitas([cita.toObject()]))[0] });
});

router.post('/citas', async (request, response) => {
  const { user } = request;
  request.requireRole(user, 'paciente');
  const fecha = requiredText(request.body?.fecha, 'La fecha', 10);
  const hora = requiredText(request.body?.hora, 'La hora', 5);
  appointmentDateTime(fecha, hora);
  const motivo = requiredText(request.body?.motivo, 'El motivo', 500);
  if (!mongoose.isObjectIdOrHexString(request.body?.medico)) {
    fail(400, 'Selecciona un médico válido.');
  }
  if (!(await Medico.exists({ _id: request.body.medico }))) {
    fail(404, 'No se encontró el médico seleccionado.');
  }
  await ensureSlotAvailable(request.body.medico, fecha, hora);
  const cita = await Cita.create({
    id_: crypto.randomUUID(),
    fecha,
    hora,
    motivo,
    paciente: String(user.perfilId),
    medico: String(request.body.medico),
    estado: 'pendiente',
  });
  response.status(201).json({ cita: (await serializeCitas([cita.toObject()]))[0] });
});

router.patch('/citas/:id/decision', async (request, response) => {
  const { user } = request;
  request.requireRole(user, 'medico');
  const cita = await Cita.findOne({
    _id: request.params.id,
    medico: String(user.perfilId),
  });
  if (!cita) fail(404, 'No se encontró la solicitud de cita.');
  if (cita.estado !== 'pendiente') fail(409, 'La cita ya fue revisada.');
  if (!['confirmar', 'rechazar'].includes(request.body?.accion)) {
    fail(400, 'La acción debe ser confirmar o rechazar.');
  }
  if (request.body.accion === 'confirmar') {
    appointmentDateTime(cita.fecha, cita.hora);
    await ensureSlotAvailable(cita.medico, cita.fecha, cita.hora, cita._id);
    cita.estado = 'confirmada';
  } else {
    cita.estado = 'rechazada';
  }
  await cita.save();
  response.json({ cita: (await serializeCitas([cita.toObject()]))[0] });
});

router.post('/citas/:id/modificacion', async (request, response) => {
  const { user } = request;
  request.requireRole(user, 'paciente');
  const cita = await Cita.findOne({
    _id: request.params.id,
    paciente: String(user.perfilId),
    estado: 'confirmada',
  });
  if (!cita) fail(404, 'No se encontró una cita confirmada para modificar.');
  const nuevaFecha = requiredText(request.body?.nueva_fecha, 'La nueva fecha', 10);
  const nuevaHora = requiredText(request.body?.nueva_hora, 'La nueva hora', 5);
  appointmentDateTime(nuevaFecha, nuevaHora);
  if (nuevaFecha === cita.fecha && nuevaHora === cita.hora) {
    fail(400, 'El nuevo horario debe ser distinto al actual.');
  }
  if (await Modificacion.exists({ cita: { $in: citaReferences(cita) }, estado: 'pendiente' })) {
    fail(409, 'Ya hay una solicitud de cambio pendiente para esta cita.');
  }
  const motivo = requiredText(request.body?.motivo, 'El motivo del cambio', 500);
  await ensureSlotAvailable(cita.medico, nuevaFecha, nuevaHora, cita._id);
  const modificacion = await Modificacion.create({
    cita: String(cita._id),
    nueva_fecha: nuevaFecha,
    nueva_hora: nuevaHora,
    motivo,
    usuario: String(user.perfilId),
    estado: 'pendiente',
  });
  response.status(201).json({ modificacion });
});

router.get('/modificaciones', async (request, response) => {
  const { user } = request;
  const field = user.rol === 'medico' ? 'medico' : 'paciente';
  const citas = await Cita.find({ [field]: String(user.perfilId) }).select('_id').lean();
  const citasById = await Cita.find({
    _id: { $in: citas.map((cita) => cita._id) },
  })
    .select('_id id_ fecha hora motivo paciente medico estado')
    .lean();
  const modifications = await Modificacion.find({
    cita: { $in: citasById.flatMap(citaReferences) },
  })
    .sort({ fecha_modificacion: -1 })
    .lean();
  const citasForUi = await serializeCitas(citasById);
  const citaById = new Map(
    citasForUi.flatMap((cita) => citaReferences(cita).map((reference) => [reference, cita])),
  );
  response.json({
    modificaciones: modifications.map((modificacion) => ({
      ...modificacion,
      cita: citaById.get(String(modificacion.cita)) || null,
    })),
  });
});

router.patch('/modificaciones/:id/decision', async (request, response) => {
  const { user } = request;
  request.requireRole(user, 'medico');
  if (!mongoose.isObjectIdOrHexString(request.params.id)) {
    fail(400, 'El identificador no es válido.');
  }
  const modificacion = await Modificacion.findById(request.params.id);
  if (!modificacion) fail(404, 'No se encontró la solicitud de modificación.');
  const citaFilter = mongoose.isValidObjectId(modificacion.cita)
    ? { _id: modificacion.cita, medico: String(user.perfilId) }
    : { id_: modificacion.cita, medico: String(user.perfilId) };
  const cita = await Cita.findOne(citaFilter);
  if (!cita) fail(404, 'No se encontró la cita asociada a la modificación.');
  if (modificacion.estado !== 'pendiente') {
    fail(409, 'La solicitud de cambio ya fue revisada.');
  }
  if (!['aprobar', 'rechazar'].includes(request.body?.accion)) {
    fail(400, 'La acción debe ser aprobar o rechazar.');
  }
  if (request.body.accion === 'aprobar') {
    if (cita.estado !== 'confirmada') fail(409, 'La cita ya no está disponible para modificar.');
    appointmentDateTime(modificacion.nueva_fecha, modificacion.nueva_hora);
    await ensureSlotAvailable(
      user.perfilId,
      modificacion.nueva_fecha,
      modificacion.nueva_hora,
      cita._id,
    );
    cita.fecha = modificacion.nueva_fecha;
    cita.hora = modificacion.nueva_hora;
    await cita.save();
    modificacion.estado = 'aprobada';
  } else {
    modificacion.estado = 'rechazada';
  }
  await modificacion.save();
  response.json({ modificacion, cita: (await serializeCitas([cita.toObject()]))[0] });
});

async function cancelCita(request, response) {
  if (!mongoose.isObjectIdOrHexString(request.params.id)) {
    fail(400, 'El identificador no es válido.');
  }
  const cita = await Cita.findOne({
    _id: request.params.id,
    paciente: String(request.user.perfilId),
    estado: { $in: activeStates },
  });
  if (!cita) fail(404, 'No se encontró una cita que puedas cancelar.');
  cita.estado = 'cancelada';
  await cita.save();
  await Modificacion.updateMany(
    { cita: { $in: citaReferences(cita) }, estado: 'pendiente' },
    { estado: 'rechazada' },
  );
  response.json({ cita: (await serializeCitas([cita.toObject()]))[0] });
}

router.patch('/citas/:id/cancelar', async (request, response) => {
  request.requireRole(request.user, 'paciente');
  await cancelCita(request, response);
});

router.delete('/citas/:id', async (request, response) => {
  request.requireRole(request.user, 'paciente');
  await cancelCita(request, response);
});

router.put('/citas/:id', async (request, response) => {
  const { user } = request;
  request.requireRole(user, 'paciente');
  const keys = Object.keys(request.body || {});
  if (keys.length !== 1 || keys[0] !== 'motivo') {
    fail(400, 'Solo puedes actualizar el motivo de una solicitud pendiente.');
  }
  const motivo = requiredText(request.body.motivo, 'El motivo', 500);
  const cita = await Cita.findOneAndUpdate(
    {
      _id: request.params.id,
      paciente: String(user.perfilId),
      estado: 'pendiente',
    },
    { $set: { motivo } },
    { new: true, runValidators: true },
  );
  if (!cita) fail(404, 'No se encontró una solicitud pendiente para actualizar.');
  response.json({ cita: (await serializeCitas([cita.toObject()]))[0] });
});

module.exports = ({ requireAuth, requireRole }) => {
  requireAuthMiddleware = requireAuth;
  requireRoleFunction = requireRole;
  return router;
};
