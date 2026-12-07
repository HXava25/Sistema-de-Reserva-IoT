# Reservas FIS · aplicación web y API

Aplicación React para la UNCP con API NestJS y PostgreSQL. Requiere Node.js 24, Docker Desktop activo y un navegador moderno con Web Locks y Web Crypto. El registro y el primer administrador usan la base PostgreSQL; no se deben introducir datos reales hasta confirmar las políticas y configurar el correo institucional.

```powershell
# Desde la raíz del proyecto: copiar apps\api\.env.example a apps\api\.env
# Edita apps\api\.env: establece una contraseña PostgreSQL segura e idéntica
# en POSTGRES_PASSWORD y DATABASE_URL; define ADMIN_INITIAL_PASSWORD (16+).
docker compose up -d postgres

# En una terminal, desde la raíz:
cd apps\api
npm install
npm run db:migrate
npm run admin:bootstrap
npm run start:dev
```

Docker publica PostgreSQL en `127.0.0.1:5433` (el contenedor escucha en `5432`); la plantilla `apps/api/.env.example` ya usa ese puerto. Si lo cambias, actualiza también `DATABASE_URL`.

En otra terminal, desde la raíz del proyecto:

```powershell
cd apps\web
npm install
npm run dev
```

Vite muestra la dirección local, normalmente `http://127.0.0.1:5173`. La web envía `/api` a la API de `http://127.0.0.1:3000`.

## Cuentas

El administrador se crea una sola vez en PostgreSQL con `npm run admin:bootstrap`, usando el nombre y la contraseña privada configurados en `apps/api/.env`. No existe una contraseña por defecto ni registro público de administradores. Para crear una cuenta estudiantil usa **Crear cuenta**; la cuenta queda activa de inmediato y no requiere verificación de correo.

El registro solicita nombres y apellidos, código, facultad, correo y contraseña. El correo se guarda para recuperar la cuenta; el inicio de sesión estudiantil usa el código y la contraseña. La recuperación envía por SMTP un código de seis dígitos, válido por 15 minutos. Sin SMTP configurado la recuperación devuelve un error y no imprime códigos ni enlaces en la terminal. El código estudiantil acepta una serie de números seguida obligatoriamente por una letra. `STUDENT_CODE_PATTERN` y `STUDENT_EMAIL_DOMAIN` se configuran en `apps/api/.env`; el dominio queda vacío hasta que la institución confirme su política. Las facultades iniciales también requieren confirmación institucional.

El calendario y la API permiten atención de lunes a viernes, en bloques de 30 minutos, entre las 08:30 y las 18:00. No se aceptan reservas ni préstamos con inicio o fin en sábado o domingo.

## Compilar y probar

```powershell
# API
cd apps\api
npm run build

# Web
cd ..\web
npm run build
npm test

# Prueba de contratos desde la raíz
cd ..\..
node --test packages/contracts/test/public-block.test.ts
```

Playwright usa el adaptador simulado en sus pruebas aisladas. La aplicación normal usa PostgreSQL.

## Límites de la simulación

El transporte simulado permanece disponible únicamente para pruebas con `VITE_API_MODE=mock`; no es seguro ni persistente. El modo normal usa PostgreSQL. Las contraseñas se almacenan derivadas con scrypt; el token de sesión de acceso solo vive en memoria y la renovación usa una cookie HttpOnly.

La migración activa el catálogo inicial de laboratorios, equipos y componentes para que pueda reservarse desde el inicio. En Administración, cada recurso tiene un botón **Activar / Poner en mantenimiento**; no se puede poner en mantenimiento si tiene reservas o préstamos vigentes. Los datos iniciales de ubicación, aforo y stock siguen siendo provisionales y deben confirmarse antes de operar con inventario real. El calendario consulta cambios cada 5 segundos y muestra ocupados los bloques con reservas pendientes o aprobadas. Los datos se guardan en el volumen Docker `fis_postgres_data`; respáldalo regularmente.

## Configuración

En `apps/api/.env` están la conexión PostgreSQL, políticas de registro, límites de reserva, credenciales iniciales del administrador y configuración SMTP. Para Gmail, activa la verificación en dos pasos en la cuenta remitente y crea una contraseña de aplicación de Google. En `apps/api/.env`, configura `SMTP_USER` con esa dirección y `SMTP_PASSWORD` con la contraseña de aplicación; `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587` y `SMTP_SECURE=false` ya están preparados. `SMTP_FROM` puede quedar vacío para usar `SMTP_USER`. Guarda y reinicia la API. La recuperación enviará el código al correo registrado en la cuenta. No uses la contraseña normal de Gmail, no subas `.env` a Git y nunca compartas credenciales por el chat.

`VITE_API_MODE=mock` activa explícitamente el mock para desarrollo/pruebas. No uses ese modo en producción. La publicación en Internet todavía requiere hosting con HTTPS, PostgreSQL administrado, correo SMTP y validar código académico, dominios y facultades con la UNCP.

## Archivos

| Ruta relativa | Responsabilidad |
|---|---|
| `index.html`, `src/main.tsx` | Entrada, rutas, guards, cabecera y temas |
| `src/style.css`, `src/ui.tsx`, `src/LabArt.tsx` | Tokens, controles y dibujo vectorial |
| `src/public.tsx` | Inicio, catálogos y calendario |
| `src/auth.tsx`, `src/request.tsx` | Acceso y solicitudes |
| `src/manage.tsx` | Historial, perfil y administración |
| `src/api.ts`, `src/types.ts` | Transporte, caché, sesión, tipos y fechas |
| `src/mock.ts`, `src/business.ts`, `src/seed.ts` | Simulación, reglas y semillas |
| `../../packages/contracts/src/index.ts` | Contratos compartidos |
| `public/assets/logos/uncp.png`, `public/assets/logos/fis.png` | Añadir los PNG oficiales. Mientras tanto se muestran siglas e iconos |
| `tests/layout.spec.ts`, `tests/flows.spec.ts`, `playwright.config.ts` | Pruebas y capturas en test-results |
| `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.json`, `vite.config.ts` | Dependencias, scripts y compilación |

