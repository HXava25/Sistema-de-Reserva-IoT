# Contratos v1 · acceso, REST y eventos

[Tipos compartidos](../packages/contracts/src/index.ts) · [Estados y restricciones](data.md)

> **Estado del MVP:** la API actual usa sesiones opacas aleatorias (hashes en PostgreSQL), cookie HttpOnly rotativa y contraseñas derivadas con scrypt; aún no implementa JWT/JWKS, AMQP, SSE ni todos los operationId de esta propuesta. No asumir que las secciones de diseño pendientes ya están desplegadas.

## Frontera de confianza

La SPA solo llama al gateway. Prefijo REST `/api/v1` en todas las tablas. Cada método y ruta se registra explícitamente. Una ruta desconocida devuelve 404. Una operación registrada sin política impide el arranque. Sin comodines públicos ni proxy arbitrario. Preflight CORS solo para orígenes, métodos y headers permitidos. Helmet, TLS, límites de cuerpo y cuotas distribuidas en Redis.

Gateway y servicio verifican firma asimétrica con algoritmo fijado, issuer, audience, vigencia, sesión, permiso y alcance. JWKS interno con rotación. En operaciones privadas consultar vigencia de sesión y versión de seguridad en Auth, fallar cerrado si no responde. Eliminar headers de identidad aportados por el cliente. Red privada y autenticación mTLS entre servicios, con permisos explícitos para cada llamada interna. El gateway reenvía el JWT en operaciones delegadas. Solo el servidor obtiene userId de sub. Las consultas personales filtran por titular en SQL.

`student` recibe permisos propios. `admin` recibe permisos de gestión, sin suplantación. Invitado es ausencia de sesión. Guards basados en permisos y alcance permiten añadir roles. Los guards React controlan navegación. La ruta de pantalla `/admin/login` es pública y distinta de la operación REST de acceso.

## Convenciones

JSON camelCase, UUID, instantes RFC 3339 con zona obligatoria, respuestas UTC ISO con milisegundos. Validación estricta Zod en límites HTTP y AMQP. Rechazar propiedades desconocidas de entrada. Listas `Page<T>` con `cursor`, `limit` de 1 a 100 y orden estable con desempate por ID. GET 200, creación 201, trámite 202, modificación 200, sin cuerpo 204. Cabecera `X-Correlation-Id` generada en el gateway.

`Idempotency-Key` UUID obligatoria al crear reservas, préstamos, ajustes, cambios operativos y al ejecutar transiciones. Misma clave y cuerpo durante 24 h devuelve el resultado original tras revalidar permisos. Cuerpo distinto → 409. Control de versión con `If-Match` en modificaciones y transiciones, 428 si falta, 412 si obsoleta. Resolver repetición antes de comparar versión. Respuestas privadas y de autenticación `Cache-Control: no-store`.

`ApiError` con mensaje seguro en español. 400 INVALID_INPUT con campos, 401 SESSION_REQUIRED, 403 FORBIDDEN, 404 NOT_FOUND, 409 SLOT_CONFLICT / INSUFFICIENT_STOCK / PROFILE_CHANGED / INVALID_TRANSITION / RESOURCE_CLOSED / KEY_REUSED, 422 POLICY_VIOLATION, 429 RATE_LIMITED con Retry-After y 503 DEPENDENCY_UNAVAILABLE. Mostrar un toast por acción, conservar selección y refrescar datos tras conflicto.

## Lecturas anónimas

| Método y ruta | Parámetros y salida |
|---|---|
| GET /overview | Secciones de laboratorios, equipos y componentes con conteos, asOf y estado ok/unavailable. Conteo null si falla |
| GET /faculties | Facultades activas con id y name |
| GET /policies | Regex, política de correo, zona, apertura, anticipación, paso y duración |
| GET /laboratories, GET /laboratories/:id | Fichas con id, name, location, capacity, amenities y estado |
| GET /equipment, GET /equipment/:id | Fichas con id, name, location, category, model y estado |
| GET /categories | id y name activos |
| GET /components, GET /components/:id | id, name, sku, categoryId, available |
| GET /availability | resourceId, from, to. Hasta 7 días. Devuelve Availability |
| GET /updates | SSE de PublicInvalidation. Límite de conexiones por IP |

Catálogos con q, categoryId o category según tipo, estado y paginación. Ocupación actual calculada por el BFF desde Reservations. Recurso en mantenimiento identificado en ficha. Calendario devuelve bloques uniformes free/busy dentro del horario habilitado, mantenimiento como busy. Sin ID de reserva, motivo, nombre, código ni facultad. Si no se conoce el estado, 503. Filtrar columnas desde la consulta y serializar con lista permitida. En SSE, resourceId identifica el activo o componente público, nunca el préstamo.

## Acceso sin JWT ordinario

| POST | Entrada | Salida |
|---|---|---|
| /auth/register | fullName, facultyId, studentCode, email, password | Cuenta activa, sin verificación de correo |
| /auth/login | studentCode, password | sesión student |
| /admin/login | username, password | sesión admin o desafío de cambio |
| /auth/forgot-password | email | 202 genérico; código de 6 dígitos por SMTP |
| /auth/reset-password | token de 6 dígitos, newPassword | 204, revocar sesiones |
| /auth/refresh | cookie válida | sesión rotada |
| /auth/logout | cookie si existe | 204, revocar familia y borrar cookie |
| /admin/initial-password | JWT restringido, currentPassword, newPassword | 204, revocar desafío y exigir nuevo login |

Las últimas tres operaciones tienen políticas específicas. El desafío firmado de 5 minutos y un uso solo autoriza el cambio inicial. Sin refresh ni permisos administrativos hasta completarlo. Sin registro público de admin. Recuperación administrativa por CLI auditada. TOTP opcional con códigos de recuperación de un uso.

Sesión con `accessToken`, `expiresIn`, `role` y `permissions`. JWT de 10 min en memoria. Refresh aleatorio de 256 bits, digest en base, familia de 7 días absolutos, cookie `__Host-refresh` HttpOnly, Secure, SameSite=Strict, Path=/ sin Domain. SPA y gateway bajo mismo origen. En POST de autenticación exigir Origin permitido y header personalizado `X-FIS-Request: 1`. Rotación atómica y revocación de familia ante reuso. Coordinar refresh simultáneos con promesa compartida y Web Locks entre pestañas. Tras 401 renovar una vez, repetir con la misma clave y solo para el mismo titular. Si falla, limpiar sesión, mostrar aviso y pedir login sin reenviar escrituras automáticamente.

Argon2id para contraseñas. Propuesta de mínimo 12 caracteres, 16 para admin. Bloqueo admin de 15 min tras 5 fallos consecutivos, cuota adicional de 5 intentos/min/IP. Estudiante 10/min/IP y bloqueo progresivo por cuenta. Limitar recuperación por IP y alias. Respuestas indistinguibles para credenciales inválidas, desafíos con digest y caducidad. Auditar éxitos y fallos. Excluir enlaces y secretos de logs y trazas.

## Operaciones privadas

| Permiso | Método y ruta | Contrato |
|---|---|---|
| profile.self | GET y PATCH /me | Perfil versionado. Editables fullName y facultyId |
| reservation.self | POST /reservations | CreateReservation → Reservation |
| reservation.self | GET /me/reservations, GET /me/reservations/:id | Historial filtrable por estado y fecha, detalle propio |
| reservation.self | POST /me/reservations/:id/cancel | Sin cuerpo → Reservation |
| loan.self | POST /loans | CreateLoan → Loan |
| loan.self | GET /me/loans, GET /me/loans/:id | Historial y detalle propio |
| loan.self | POST /me/loans/:id/cancel | Sin cuerpo → Loan |
| notice.self | GET /me/notices, POST /me/notices/:id/read | Avisos propios y marca de lectura, ambos roles |
| session.self | POST /auth/change-password | currentPassword, newPassword → 204 y revocación, ambos roles |

Nombre de 2 a 160 caracteres, facultad activa, código según regex, motivo/curso de 3 a 300 caracteres, observaciones opcionales hasta 1000. De 1 a 50 líneas distintas por préstamo. Fecha y horas se expresan como startsAt y endsAt. Si difieren los datos del perfil, corregir en Mi perfil y volver a confirmar. Nunca aceptar privilegios ni titular en el cuerpo.

## Administración

Todas las rutas de esta tabla llevan además `/admin`. Las llaves representan alternativas finitas que se expanden en rutas individuales.

| Permiso | Métodos y rutas | Contrato |
|---|---|---|
| dashboard.read | GET /dashboard | Uso por periodo, pendientes y vencidos por fuente |
| reservation.manage | GET /reservations, GET /reservations/:id, POST /reservations/:id/{approve,reject} | Lista, detalle o decisión. reason obligatorio al rechazar |
| loan.manage | GET /loans, GET /loans/:id, POST /loans/:id/{approve,reject,deliver,return} | Mismo criterio, devolución completa |
| catalog.manage | GET y POST /{laboratories,equipment}, GET, PATCH y DELETE /{laboratories,equipment}/:id | Campos de ficha y assetCode. Alta y baja → 202 con changeId |
| catalog.manage | POST /resources/:id/changes, GET /changes/:id | targetState, reason → 202. Consultar pending, accepted o rejected |
| inventory.manage | GET y POST /{components,categories}, GET, PATCH y DELETE /{components,categories}/:id | Datos de ficha y threshold para componente. Alta con initialStock. Baja lógica |
| inventory.manage | POST /components/:id/adjustments | delta entero distinto de cero y reason → saldos actualizados |
| student.manage | GET /students, GET y PATCH /students/:id | Buscar, consultar y corregir nombre o facultad |
| student.manage | POST /students/:id/{suspend,activate} | reason → estado de Auth. Suspensión conserva compromisos previos |
| audit.read | GET /audit | service, from, to, actorId, action. Consulta paginada al dueño indicado |
| report.manage | POST /exports, GET /exports/:id, GET /exports/:id/download | Fase 5. format xlsx/pdf y periodo → 202, estado y archivo |

PATCH de catálogo excluye estado operativo y stock. Rechazar baja de categorías en uso. Dashboard parcial indica fuentes caídas. Auditoría y exportación solo para administrador. OpenAPI por servicio, composición en CI por operationId único y permisos. Swagger agregado en `/admin/docs` con permiso `docs.read`. Excluir operaciones internas.

## Contratos internos y mensajería

REST privado bajo `/internal/v1`. Users lee `GET /registrations/:id` en Auth. Reservations e Inventory leen `GET /profiles/:id` en Users con identidad delegada. Notifications obtiene el destino mediante `GET /recipients/:id` en Auth y consulta estado mínimo en el dueño. Servicios verifican sesión con `POST /sessions/introspect`. Ninguna ruta interna se publica en el gateway.

Exchange topic `fis.events`, clave `producer.type.v1`, cola por consumidor. `DomainEvent` define el sobre y payload discriminado por type. aggregateId identifica cuenta, recurso, reserva, préstamo o componente según el evento. La versión es local al productor y agregado. Varios tipos pueden compartir versión, deduplicar por eventId. Cambios incompatibles requieren v2 y convivencia durante migración.

| Productor | Eventos | Suscriptores |
|---|---|---|
| Auth / Users | RegistrationRequested / ProfileCreated, ProfileRejected | Users / Auth respectivamente |
| Catalog / Reservations | ResourceChangeRequested / ResourceChangeResolved | Reservations / Catalog respectivamente |
| Catalog | ResourceUpdated tras edición o resolución | Gateway, Reports |
| Reservations | ReservationCreated, Approved, Rejected, Cancelled, Expired, Completed con prefijo Reservation | Notifications, Reports, gateway para invalidación |
| Inventory | LoanRequested, Approved, Rejected, Cancelled, Delivered, Returned, Expired, Overdue con prefijo Loan | Notifications y Reports |
| Inventory | ComponentUpdated, StockChanged, StockLow | Gateway y Reports para los dos primeros, Notifications para alertar al admin |

Los UUID internos se tratan como datos seudonimizados. ACL por cola, TLS, retención acotada también en colas de errores. El gateway construye mensajes SSE nuevos y descarta el sobre privado. Redis Pub/Sub distribuye las invalidaciones entre réplicas.

## Privacidad institucional

Aplicar minimización, cifrado de backups, acceso restringido y trazabilidad. Antes de producción, la UNCP debe validar finalidad, base de tratamiento, aviso de privacidad, plazos de conservación y procedimiento para ejercer derechos sobre perfiles, snapshots y respaldos conforme a la Ley N.° 29733 y su [reglamento](https://www.gob.pe/institucion/smv/normas-legales/6426760-016-2024-jus). Definir anonimización al vencer los plazos y procedimiento de incidentes. Este diseño no certifica cumplimiento legal.
