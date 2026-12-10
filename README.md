# Vitalis

Aplicación web para administrar citas médicas, construida con Node.js, Express, MongoDB, Mongoose y JavaScript del navegador.

## Requisitos

- Node.js 18 o posterior.
- Una instancia de MongoDB accesible.

## Iniciar localmente

1. Instala dependencias con `npm install`.
2. Crea un archivo `.env` en la raíz y configura la URI de MongoDB Atlas o una instancia local:

   ```dotenv
   MONGO_URI=mongodb://localhost:27017
   PORT=3000
   SESSION_SECRET=usa-un-valor-aleatorio-largo
   ```

   Para generar un secreto local puedes ejecutar `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Si no defines `SESSION_SECRET` en desarrollo, se genera uno temporal y las sesiones activas se cerrarán al reiniciar el servidor.
   La aplicación selecciona la base de datos `Vitals`; las citas se guardan en la colección `Citas`, de acuerdo con el modelo del proyecto.
3. Ejecuta `npm start` y abre `http://localhost:3000`.

En producción, configura `SESSION_SECRET` con un valor aleatorio privado y sirve la aplicación detrás de HTTPS.

## Flujos disponibles

- Pacientes y médicos crean una cuenta e inician sesión con correo y contraseña.
- El paciente solicita una cita futura eligiendo médico, fecha, hora y motivo.
- La solicitud queda pendiente hasta que el médico la confirme o la rechace. Las citas duran 30 minutos y no se permiten horarios solapados.
- El paciente puede cancelar una cita pendiente o confirmada, y solicitar un cambio de fecha u hora para una cita confirmada.
- El cambio permanece pendiente hasta que el médico lo aprueba o rechaza. Si se aprueba, la cita se actualiza en la agenda.
- Cada cuenta solo puede consultar las citas de su propio perfil.

La creación de cuentas de médico está habilitada para facilitar pruebas y demostraciones. Antes de usar el sistema en un consultorio real, restringe el alta de médicos a personal autorizado y revisa los requisitos de privacidad y operación aplicables.

Si Atlas no conecta, verifica que el clúster esté activo y que la IP del servidor esté permitida en *Network Access*. La aplicación no imprime la URI ni credenciales en sus mensajes de error.
