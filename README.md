# Sistema de reservas FIS-UNCP

Aplicación web para consultar y gestionar la disponibilidad de laboratorios y equipos, y solicitar préstamos de componentes electrónicos de la Facultad de Ingeniería de Sistemas de la Universidad Nacional del Centro del Perú (UNCP).

El proyecto incluye una interfaz web React, una API REST NestJS y una base de datos PostgreSQL. La aplicación está pensada para ejecutarse localmente; los registros iniciales del catálogo contienen datos provisionales que deben validarse antes de usarlos para operaciones reales.

## Funcionalidades

### Visitantes

- Consultar un resumen de laboratorios, equipos y componentes disponibles.
- Explorar catálogos con búsqueda y filtros por categoría y estado.
- Ver información de cada recurso, como código, ubicación, capacidad, características, categoría y stock.
- Consultar el calendario de laboratorios y equipos por día o semana laboral.
- Ver bloques libres, ocupados y recursos en mantenimiento. La disponibilidad pública no expone quién realizó una reserva.
- Iniciar una solicitud desde un catálogo o desde un bloque libre del calendario. Si todavía no hay una sesión, la selección se conserva al abrir el acceso.

### Estudiantes

- Crear una cuenta con nombres y apellidos, facultad, código de estudiante, correo y contraseña. El registro queda activo inmediatamente y permite iniciar sesión sin esperar una verificación de correo.
- Iniciar sesión con el código de estudiante y la contraseña.
- Recuperar la contraseña mediante un código enviado por correo electrónico. El código caduca a los 15 minutos; esta función requiere SMTP.
- Consultar y actualizar el nombre y la facultad del perfil. El código de estudiante y el correo no se editan desde el perfil.
- Solicitar la reserva de un laboratorio o equipo indicando horario, motivo o curso y, opcionalmente, observaciones.
- Solicitar uno o varios componentes en un préstamo, indicando cantidades, intervalo, motivo o curso y observaciones.
- Consultar el historial propio de reservas y préstamos, revisar sus detalles y cancelar solicitudes cuando las reglas lo permiten.

### Administración

- Acceder con una cuenta administrativa creada mediante el comando de inicialización.
- Consultar un panel con el resumen de reservas, préstamos y componentes con stock bajo.
- Revisar solicitudes y aprobarlas o rechazarlas. Al rechazar, se debe registrar un motivo.
- Gestionar préstamos: aprobar, rechazar, registrar la entrega durante el intervalo autorizado y registrar la devolución.
- Administrar laboratorios, equipos y componentes: crear, editar, poner en mantenimiento, reactivar y retirar recursos.
- Ajustar existencias de componentes registrando una variación y su motivo.
- Consultar la lista de estudiantes, editar su nombre o facultad y activar o suspender su cuenta con un motivo.
- Consultar el registro de auditoría de operaciones administrativas.

## Reglas principales

- Las reservas y préstamos deben ser futuros y realizarse de lunes a viernes, entre las 08:30 y las 18:00, en intervalos de 30 minutos (hora de Perú).
- Las reservas son para un único laboratorio o equipo, no pueden cruzar días y respetan la anticipación y duración máxima configuradas.
- Los bloques ocupados incluyen reservas pendientes y aprobadas. PostgreSQL aplica una restricción de exclusión para impedir reservas superpuestas del mismo recurso, incluso si llegan solicitudes simultáneas.
- La solicitud de préstamo puede incluir hasta 50 componentes distintos. Al solicitarla se valida el stock; el stock se descuenta al aprobarla y se repone al cancelar un préstamo aprobado, al vencer sin entrega o al registrar una devolución.
- Los cambios de estado dependen del estado actual y del horario. Por ejemplo, una entrega solo se registra durante el intervalo aprobado y una devolución solo después de la entrega o cuando el préstamo está vencido.
- Los recursos en mantenimiento no pueden recibir nuevas solicitudes. No se pueden retirar recursos con asignaciones vigentes.
- Las operaciones de actualización usan versiones de registro para detectar cambios concurrentes; un formulario desactualizado debe volver a cargarse.
- Los límites de reserva, el formato del código estudiantil y el dominio de correo permitido (opcional) se configuran en la API.

## Tecnologías y arquitectura actual

- **Lenguajes:** TypeScript para la web, la API y los contratos compartidos; JavaScript para pruebas Node.js; SQL para el esquema, migraciones y consultas de PostgreSQL; HTML para la entrada de la web; CSS para los estilos.
- **Frameworks y librerías web:** React 19, React Router 7, TanStack Query, Zustand, React Hook Form, Zod, Framer Motion, Tailwind CSS 4, Sonner, Lucide y Axios.
- **Frameworks y librerías de servidor:** NestJS 11 sobre Express, Node.js y el cliente `pg` para PostgreSQL; Nodemailer para correo SMTP.
- **Herramientas e infraestructura:** Vite para desarrollo y compilación de la web, PostgreSQL 17 como base de datos, Docker Compose para el contenedor local, npm para dependencias, Node.js Test Runner y Playwright para pruebas.
- **Acceso:** contraseñas derivadas con scrypt; tokens de acceso de corta duración y refresh token rotativo en cookie HttpOnly. En producción, la cookie se marca como `Secure`.

La API actual es una aplicación modular única conectada a una base PostgreSQL. Los diagramas y propuestas de microservicios, RabbitMQ, Redis, SSE, reportes y despliegue distribuido en [`docs/architecture.md`](docs/architecture.md) y [`docs/contracts.md`](docs/contracts.md) describen una posible evolución; no son servicios necesarios ni están todos implementados en esta versión.

### Diagrama de infraestructura local

Este diagrama representa lo que se ejecuta durante el desarrollo local. El contenedor Docker solo aloja PostgreSQL; la web y la API se ejecutan como procesos Node.js separados.

```mermaid
flowchart LR
    Browser["Navegador"]
    Vite["Vite + React SPA<br/>127.0.0.1:5173"]
    API["API NestJS + Express<br/>127.0.0.1:3000"]
    Auth["Autenticación<br/>sesiones y contraseñas"]
    App["Aplicación<br/>catálogo, reservas,<br/>préstamos y administración"]
    PG["PostgreSQL 17<br/>contenedor Docker<br/>127.0.0.1:5433"]
    Volume["Volumen Docker<br/>fis_postgres_data"]
    SMTP["Servidor SMTP<br/>opcional"]

    Browser <-->|"Web y solicitudes /api/v1"| Vite
    Vite -->|"Proxy /api"| API
    API --> Auth
    API --> App
    Auth -->|"Consultas SQL"| PG
    App -->|"Consultas SQL"| PG
    PG --- Volume
    Auth -.->|"Nodemailer: recuperación/verificación"| SMTP
```

### Diagrama de módulos y flujo funcional

La aplicación web es una SPA. Los módulos de interfaz comparten la misma API REST; el servidor valida la sesión y aplica las reglas de negocio antes de guardar cambios en PostgreSQL.

```mermaid
flowchart TB
    Roles["Visitante · Estudiante · Administrador"]
    SPA["Aplicación React"]
    Public["Inicio · Catálogos · Calendario"]
    Student["Acceso · Perfil · Solicitudes<br/>Mis reservas · Mis préstamos"]
    Admin["Panel · Reservas · Préstamos<br/>Inventario · Estudiantes · Auditoría"]
    REST["API REST /api/v1"]
    Auth["AuthController<br/>AuthService"]
    Application["ApplicationController<br/>ApplicationService"]
    DB["PostgreSQL<br/>cuentas · sesiones · facultades<br/>recursos · reservas · préstamos<br/>stock · auditoría"]
    Mail["SMTP"]

    Roles --> SPA
    SPA --> Public
    SPA --> Student
    SPA --> Admin
    Public -->|"Catálogos y disponibilidad"| REST
    Student -->|"Registro, sesión y operaciones propias"| REST
    Admin -->|"Gestión protegida por rol"| REST
    REST --> Auth
    REST --> Application
    Auth --> DB
    Application --> DB
    Auth -.-> Mail
```

### Lenguajes, frameworks y herramientas

| Categoría | Tecnología | Uso en el proyecto |
|---|---|---|
| Lenguaje | TypeScript / TSX | Interfaz React, API NestJS y contratos compartidos |
| Lenguaje | JavaScript | Prueba de API `password.test.js` y ejecución sobre Node.js |
| Lenguaje | SQL | Migraciones, restricciones y consultas de PostgreSQL |
| Lenguaje de interfaz | HTML y CSS | Documento de entrada `index.html` y estilos de la aplicación |
| Framework web | React 19 | Componentes y pantallas de la SPA |
| Framework de API | NestJS 11 | Controladores, módulos y servicios del backend |
| Servidor HTTP | Express 5 | Adaptador HTTP utilizado por NestJS |
| Enrutamiento | React Router 7 | Rutas públicas, de estudiante y administrativas |
| Datos y estado | TanStack Query 5, Zustand 5 | Consultas/cache del servidor y estado de sesión/interfaz |
| Formularios y validación | React Hook Form, Zod | Formularios y validación de entradas en la web |
| Estilos e interfaz | Tailwind CSS 4, CSS, Lucide, Sonner | Estilos, iconos y notificaciones |
| Animaciones | Framer Motion 12 | Transiciones de interfaz con respeto por movimiento reducido |
| Herramientas de desarrollo | Vite 7, Node.js 24, npm | Servir, compilar y ejecutar los proyectos |
| Base de datos | PostgreSQL 17, `pg` | Persistencia relacional y acceso desde la API |
| Contenedores | Docker Compose | Ejecución local de PostgreSQL con volumen persistente |
| Pruebas | Node.js Test Runner, Playwright | Pruebas de API, contratos y flujos de navegador |

## Estructura del proyecto

```text
apps/
  api/
    migrations/       Esquema, catálogo inicial y migraciones
    src/              API, autenticación, base de datos y reglas
    test/              Pruebas unitarias de contraseña y validación
  web/
    src/               Interfaz pública, acceso, solicitudes y administración
    tests/             Pruebas de interfaz con Playwright
packages/
  contracts/           Tipos y contratos compartidos
docs/
  architecture.md      Arquitectura actual y propuesta de evolución
  contracts.md         Contratos y lineamientos de API
  data.md              Modelo de datos y reglas de integridad
docker-compose.yml     PostgreSQL para desarrollo local
```

## Requisitos

- Node.js 24.
- npm.
- Docker Desktop con Docker Compose.
- Un navegador moderno. Las pruebas web usan Playwright y Microsoft Edge por defecto.

## Instalación y ejecución local

Los siguientes comandos son para PowerShell y se ejecutan desde la raíz del proyecto.

### 1. Configurar el entorno y PostgreSQL

```powershell
Copy-Item apps\api\.env.example apps\api\.env
```

Edita `apps\api\.env` en tu máquina. Configura una contraseña segura en `POSTGRES_PASSWORD` y utiliza esa misma contraseña, codificada para URL si es necesario, en `DATABASE_URL`. Define también `ADMIN_USERNAME` y `ADMIN_INITIAL_PASSWORD`; la contraseña inicial del administrador debe tener al menos 16 caracteres.

El archivo `.env` contiene configuración privada: no lo subas a Git ni compartas sus valores. El repositorio incluye `.env.example` como plantilla, con valores de reemplazo.

Inicia PostgreSQL:

```powershell
docker compose up -d postgres
```

Docker publica PostgreSQL en `127.0.0.1:5433`; dentro del contenedor escucha en el puerto `5432`.

### 2. Inicializar y ejecutar la API

En una terminal:

```powershell
Set-Location apps\api
npm install
npm run db:migrate
npm run admin:bootstrap
npm run start:dev
```

Las migraciones crean las tablas, agregan las facultades y cargan el catálogo inicial. `admin:bootstrap` crea el administrador configurado en `.env`; no cambia ni reemplaza una cuenta administrativa existente. La API escucha por defecto en `http://127.0.0.1:3000`.

### 3. Ejecutar la aplicación web

En otra terminal, desde la raíz del proyecto:

```powershell
Set-Location apps\web
npm install
npm run dev
```

Vite muestra la dirección local, normalmente `http://127.0.0.1:5173`. La web envía las llamadas `/api` a la API local.

### Correo de recuperación

La recuperación de contraseña requiere que `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` y `SMTP_PASSWORD` estén configurados en `apps\api\.env`. En Gmail, usa una contraseña de aplicación y no la contraseña normal de la cuenta. Si SMTP no está configurado, la solicitud de recuperación no se completa.

## Modo de demostración

La interfaz contiene un adaptador simulado para pruebas y demostraciones. Para activarlo explícitamente, inicia Vite con `VITE_API_MODE=mock`. Este modo guarda datos ficticios en el almacenamiento local del navegador, no usa PostgreSQL y no ofrece seguridad ni persistencia compartida; no se debe usar en producción.

Playwright configura este modo de forma automática para ejecutar pruebas aisladas. La aplicación normal usa la API y PostgreSQL.

## Pruebas y compilación

Ejecuta cada bloque desde el directorio indicado:

```powershell
# API: compilar y ejecutar las pruebas
Set-Location apps\api
npm test

# Web: verificar tipos y compilar
Set-Location ..\web
npm run build

# Web: pruebas end-to-end con Playwright
npm test

# Contratos compartidos, desde la raíz
Set-Location ..\..
node --test packages/contracts/test/public-block.test.ts
```

## Configuración de la API

Las opciones principales de `apps\api\.env.example` son:

| Variable | Propósito |
|---|---|
| `API_HOST`, `API_PORT` | Dirección y puerto de escucha de la API |
| `WEB_ORIGIN` | Origen de la web permitido por CORS |
| `DATABASE_URL`, `DATABASE_SSL` | Conexión y opción SSL de PostgreSQL |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Base y credenciales que consume Docker Compose |
| `STUDENT_CODE_PATTERN` | Expresión regular permitida para el código estudiantil |
| `STUDENT_EMAIL_DOMAIN` | Dominio de correo permitido; vacío significa que no se restringe |
| `MIN_RESERVATION_HOURS` | Anticipación mínima de las reservas |
| `MAX_RESERVATION_DAYS` | Anticipación máxima de las reservas |
| `MAX_RESERVATION_HOURS` | Duración máxima de una reserva |
| `ADMIN_USERNAME`, `ADMIN_INITIAL_PASSWORD` | Cuenta que crea `npm run admin:bootstrap` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Envío de mensajes de verificación y recuperación |

El catálogo y las ubicaciones iniciales son datos de referencia; deben cotejarse con los recursos reales de la FIS antes de operar. Para una publicación en Internet también hacen falta infraestructura de producción, HTTPS, una base de datos administrada, correo configurado y políticas institucionales confirmadas.

## Endpoints principales

Todas las rutas de la API llevan el prefijo `/api/v1`. La API exige el encabezado `X-FIS-Request: 1`; el cliente web ya lo envía.

| Función | Rutas principales |
|---|---|
| Estado, políticas y facultades | `GET /health`, `GET /policies`, `GET /faculties` |
| Catálogos públicos | `GET /laboratories`, `GET /equipment`, `GET /components` |
| Disponibilidad pública | `GET /availability?resourceId=…&from=…&to=…` |
| Registro y sesión | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` |
| Verificación y recuperación | `POST /auth/verify-email`, `POST /auth/resend-verification`, `POST /auth/forgot-password`, `POST /auth/reset-password` |
| Perfil del estudiante | `GET /me`, `PATCH /me` |
| Reservas del estudiante | `POST /reservations`, `GET /me/reservations`, `POST /me/reservations/:id/:action` |
| Préstamos del estudiante | `POST /loans`, `GET /me/loans`, `POST /me/loans/:id/:action` |
| Administración | `POST /admin/login`, `GET /admin/students`, `GET /admin/reservations`, `GET /admin/loans`, `GET /admin/audit` |
| Catálogo administrativo | `GET`, `POST`, `PATCH` y `DELETE /admin/:kind[/:id]`; `POST /admin/components/:id/adjustments` |

Las acciones de reservas y préstamos admitidas por rol incluyen `approve`, `reject`, `cancel`, `deliver` y `return`, sujetas al tipo de solicitud, su estado y su horario. Las rutas administrativas de estudiantes permiten editar, suspender y activar cuentas.

## Documentación adicional

- [`apps/web/README.md`](apps/web/README.md): guía de inicio y detalles del cliente web.
- [`docs/architecture.md`](docs/architecture.md): arquitectura implementada y propuesta de evolución.
- [`docs/contracts.md`](docs/contracts.md): contratos y decisiones de API.
- [`docs/data.md`](docs/data.md): modelo de datos y reglas de integridad.
