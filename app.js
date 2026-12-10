require('dotenv').config();

const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const mongoose = require('mongoose');
const { connectDB } = require('./coneccion');
const Medico = require('./models/Medico');
const Paciente = require('./models/Paciente');
const Usuario = require('./models/Usuario');
const createCitasRouter = require('./routes/citas_routes');

const app = express();
const scrypt = (password, salt, length) =>
  new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, length, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey);
    });
  });
const sessionSecret =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const sessionDuration = 7 * 24 * 60 * 60;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requiredText(value, label, maxLength = 500) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw new HttpError(400, `${label} es obligatorio y no debe exceder ${maxLength} caracteres.`);
  }
  return value.trim();
}

function createSession(userId) {
  const payload = Buffer.from(
    JSON.stringify({ userId: String(userId), expiresAt: Date.now() + sessionDuration * 1000 }),
  ).toString('base64url');
  const signature = crypto
    .createHmac('sha256', sessionSecret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${signature}`;
}

function readSession(request) {
  const cookie = request.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('vitals_session='))
    ?.slice('vitals_session='.length);
  if (!cookie) return null;

  const [payload, signature] = cookie.split('.');
  if (!payload || !signature) return null;
  const expected = crypto.createHmac('sha256', sessionSecret).update(payload).digest();
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    return null;
  }

  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return session.userId && session.expiresAt > Date.now() ? session : null;
  } catch {
    return null;
  }
}

function setSessionCookie(response, token, maxAge) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  response.setHeader(
    'Set-Cookie',
    `vitals_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`,
  );
}

async function loadProfile(user) {
  const Profile = user.rol === 'medico' ? Medico : Paciente;
  const profile = await Profile.findById(user.perfilId).lean();
  if (!profile) throw new HttpError(404, 'No se encontró el perfil de la cuenta.');
  return profile;
}

async function publicUser(user) {
  const profile = await loadProfile(user);
  return {
    id: String(user._id),
    rol: user.rol,
    correo: user.correo,
    perfilId: String(user.perfilId),
    nombre: profile.nombre,
    especialidad: profile.especialidad || '',
  };
}

async function requireAuth(request, response, next) {
  const session = readSession(request);
  if (!session) {
    response.status(401).json({ error: 'Inicia sesión para continuar.' });
    return;
  }
  try {
    const user = await Usuario.findById(session.userId).lean();
    if (!user) {
      response.status(401).json({ error: 'La sesión ya no es válida. Inicia sesión de nuevo.' });
      return;
    }
    request.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

function requireRole(user, role) {
  if (user.rol !== role) {
    throw new HttpError(403, 'No tienes permiso para realizar esta acción.');
  }
}

async function register(data) {
  const nombre = requiredText(data.nombre, 'El nombre', 120);
  const correo = requiredText(data.correo, 'El correo', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
    throw new HttpError(400, 'Escribe un correo electrónico válido.');
  }
  if (typeof data.password !== 'string' || data.password.length < 8 || data.password.length > 128) {
    throw new HttpError(400, 'La contraseña debe tener entre 8 y 128 caracteres.');
  }
  if (!['paciente', 'medico'].includes(data.rol)) {
    throw new HttpError(400, 'Selecciona si tu cuenta es de paciente o médico.');
  }
  if (await Usuario.exists({ correo })) {
    throw new HttpError(409, 'Ya existe una cuenta con ese correo.');
  }

  const profileData = {
    nombre,
    telefono: typeof data.telefono === 'string' ? data.telefono.trim().slice(0, 30) : '',
  };
  let profile;
  if (data.rol === 'paciente') {
    if (data.edad !== '' && data.edad !== undefined) {
      const edad = Number(data.edad);
      if (!Number.isInteger(edad) || edad < 0 || edad > 125) {
        throw new HttpError(400, 'La edad debe ser un número entre 0 y 125.');
      }
      profileData.edad = edad;
    }
    profileData.correo = correo;
    profile = await Paciente.create(profileData);
  } else {
    profileData.especialidad = requiredText(data.especialidad, 'La especialidad', 120);
    profileData.cedula = typeof data.cedula === 'string' ? data.cedula.trim().slice(0, 40) : '';
    profile = await Medico.create(profileData);
  }

  try {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = await scrypt(data.password, salt, 64);
    return await Usuario.create({
      correo,
      passwordHash: `${salt}:${hash.toString('hex')}`,
      rol: data.rol,
      perfilId: String(profile._id),
    });
  } catch (error) {
    await profile.deleteOne();
    if (error.code === 11000) throw new HttpError(409, 'Ya existe una cuenta con ese correo.');
    throw error;
  }
}

async function passwordMatches(password, storedHash) {
  const [salt, hash] = storedHash.split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = await scrypt(password, salt, expected.length);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

app.disable('x-powered-by');
app.use((request, response, next) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Referrer-Policy', 'same-origin');
  response.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self'; script-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  );
  next();
});
app.use(express.json({ limit: '1mb' }));

app.post('/api/register', async (request, response) => {
  const user = await register(request.body);
  setSessionCookie(response, createSession(user._id), sessionDuration);
  response.status(201).json({ user: await publicUser(user) });
});

app.post('/api/login', async (request, response) => {
  const correo = requiredText(request.body?.correo, 'El correo', 254).toLowerCase();
  if (typeof request.body?.password !== 'string' || request.body.password.length > 128) {
    throw new HttpError(400, 'Escribe una contraseña válida.');
  }
  const user = await Usuario.findOne({ correo });
  if (!user || !(await passwordMatches(request.body.password, user.passwordHash))) {
    throw new HttpError(401, 'El correo o la contraseña no son correctos.');
  }
  setSessionCookie(response, createSession(user._id), sessionDuration);
  response.json({ user: await publicUser(user) });
});

app.post('/api/logout', (request, response) => {
  setSessionCookie(response, '', 0);
  response.json({ message: 'Sesión cerrada.' });
});

app.get('/api/me', requireAuth, async (request, response) => {
  response.json({ user: await publicUser(request.user) });
});

app.get('/api/doctores', async (request, response) => {
  const doctores = await Medico.find().select('nombre especialidad').sort('nombre').lean();
  response.json({ doctores });
});

app.use('/api', createCitasRouter({ requireAuth, requireRole }));
app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html' }));

app.use('/api', (request, response) => {
  response.status(404).json({ error: 'No se encontró la ruta solicitada.' });
});

app.use((error, request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  if (error instanceof HttpError) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  if (Number.isInteger(error.status) && error.status >= 400 && error.status < 500) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  if (error.name === 'ValidationError' || error.name === 'CastError' || error.type === 'entity.parse.failed') {
    response.status(400).json({ error: 'Los datos enviados no son válidos.' });
    return;
  }
  console.error('Error al procesar la solicitud:', error.name, error.message);
  response.status(500).json({ error: 'Ocurrió un error interno. Intenta de nuevo.' });
});

async function start() {
  if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
    throw new Error('Define SESSION_SECRET con un valor aleatorio antes de iniciar en producción.');
  }
  await connectDB();
  const port = Number(process.env.PORT) || 3000;
  const server = app.listen(port, () => {
    console.log(`Vitalis está disponible en http://localhost:${port}`);
  });
  return server;
}

if (require.main === module) {
  start().catch((error) => {
    console.error('No se pudo iniciar Vitalis:', error.name);
    if (error.name === 'MongooseServerSelectionError') {
      console.error(
        'Verifica que el clúster esté activo y que la IP de este servidor esté permitida en MongoDB Atlas.',
      );
    } else {
      console.error(error.message);
    }
    process.exitCode = 1;
  });
}

module.exports = { app, start };
