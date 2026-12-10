# Base de Conocimiento - Resolución de Errores (Node.js y MongoDB)

## Registro 1: Error de autenticación (Caso 1)
- **Fecha:** 17/11/2026
- **Error:** `bad auth : authentication failed`
- **Síntomas:** La aplicación no logra conectarse a MongoDB Atlas y devuelve un error de rechazo de credenciales en la terminal.
- **Causa:** Usuario o contraseña incorrectos en la URI, o uso de caracteres especiales sin codificar en la contraseña.
- **Solución:** Verificar el usuario en *Database Access* de Atlas, restablecer la contraseña y actualizar la cadena de conexión en el archivo `.env`.

---

## Registro 2: Fallo de conexión al clúster (Caso 2)
- **Fecha:** 17/11/2026
- **Error:** `Could not connect to any servers in your MongoDB Atlas cluster`
- **Síntomas:** El servidor intenta conectarse pero agota el tiempo de espera (timeout) sin alcanzar los nodos de la base de datos.
- **Causa:** Bloqueo de red, firewall local o clúster pausado en Atlas.
- **Solución:** Verificar que el clúster esté activo y registrar la dirección IP del equipo en la sección *Network Access* de MongoDB Atlas.

---

## Registro 3: Módulo Mongoose no encontrado (Caso 3)
- **Fecha:** 17/11/2026
- **Error:** `Cannot find module 'mongoose'`
- **Síntomas:** La ejecución de Node.js se detiene inmediatamente al intentar ejecutar `require('mongoose')` o `import mongoose`.
- **Causa:** La dependencia `mongoose` no ha sido instalada en el entorno local o falta la carpeta `node_modules`.
- **Solución:** Ejecutar `npm install mongoose` en la raíz del proyecto y verificar que se agregue al archivo `package.json`.

---

## Registro 4: Esquema de URI inválido (Caso 4)
- **Fecha:** 17/11/2026
- **Error:** `Invalid scheme, expected connection string to start with "mongodb://" or "mongodb+srv://"`
- **Síntomas:** El driver de MongoDB rechaza la cadena de conexión antes siquiera de intentar conectarse a la red.
- **Causa:** La URI está vacía (`undefined` por no cargar el `.env`), tiene espacios al inicio o carece del prefijo `mongodb+srv://`.
- **Solución:** Validar que el archivo `.env` esté cargado correctamente (`dotenv`), eliminar espacios extra y copiar la URI exacta desde Atlas.

---

## Registro 5: Dirección IP no autorizada
- **Fecha:** 17/11/2026
- **Error:** `IP not whitelisted`
- **Síntomas:** MongoDB Atlas rechaza la conexión entrante desde la computadora o servidor donde corre el backend.
- **Causa:** La dirección IP pública desde la que se realiza la petición no está incluida en la lista blanca (Whitelist) de seguridad de Atlas.
- **Solución:** Ingresar a MongoDB Atlas > *Network Access*, hacer clic en *Add IP Address* y agregar la IP actual (o `0.0.0.0/0` en entornos de prueba).

---

## Registro 6: Módulo general no encontrado
- **Fecha:** 17/11/2026
- **Error:** `Cannot find module '<nombre_modulo>'`
- **Síntomas:** Node.js arroja un `MODULE_NOT_FOUND` al iniciar la aplicación o al importar un archivo local o paquete externo.
- **Causa:** Dependencia faltante en `node_modules`, ruta relativa mal escrita (ej. `./ruta` vs `../ruta`) o error de mayúsculas/minúsculas en el nombre del archivo.
- **Solución:** Si es un paquete externo, ejecutar `npm install`; si es un archivo local, corregir la ruta relativa y la extensión en el `import` o `require`.