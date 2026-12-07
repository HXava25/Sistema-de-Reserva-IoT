# Reservas y préstamos FIS · UNCP, Huancayo
## Fase 0 · Propuesta para aprobación

[Modelo y diagramas ER](data.md) · [API, seguridad y eventos](contracts.md) · [Contratos TypeScript](../packages/contracts/src/index.ts)

> **Estado actualizado:** el primer backend funcional se está implementando como una API modular NestJS con PostgreSQL, no como los ocho microservicios de esta propuesta. Esta simplificación responde a la decisión de poner la aplicación en marcha localmente primero. La arquitectura distribuida descrita aquí es una posible evolución, no infraestructura existente ni necesaria para ejecutar el MVP. La guía de arranque está en [apps/web/README.md](../apps/web/README.md).

**Decisión central.** Un laboratorio o equipo se asigna por intervalo. Un componente se presta por cantidad. La primera garantía vive en Reservations y la segunda en Inventory. El calendario orienta al visitante. La transacción que acepta la operación decide si todavía hay disponibilidad.

## Límites y comunicación

```mermaid
flowchart TD
  SPA[React] <-->|HTTPS y SSE| G[API Gateway]
  G --> A[Auth]
  G --> U[Users]
  G --> C[Catalog]
  G --> R[Reservations]
  G --> I[Inventory Loans]
  G --> N[Notifications]
  G --> P[Reports · fase 5]
  R -->|perfil| U
  I -->|perfil| U
  N -->|destino verificado| A
  G --> D[Redis]
  A -. RegistrationRequested .-> B[RabbitMQ]
  B -. alta .-> U
  U -. ProfileCreated / ProfileRejected .-> B
  B -. resultado .-> A
  C -. ResourceChangeRequested .-> B
  B -. cambio operativo .-> R
  R -. ResourceChangeResolved / ReservationCreated .-> B
  B -. resultado .-> C
  I -. LoanApproved / LoanReturned / StockLow .-> B
  B -. avisos .-> N
  B -. proyecciones .-> P
  B -. invalidación pública .-> G
```

Flechas continuas para llamadas directas y discontinuas para mensajes. Se conservan los ocho servicios propuestos. Cada servicio con persistencia tiene su propia base y usuario PostgreSQL. El gateway carece de base de negocio.

| Servicio | Decide y conserva | Límite |
|---|---|---|
| api-gateway | Rutas permitidas, validación JWT, cuotas, CORS, composición de inicio y dashboard, SSE | Sin SQL ni decisiones de disponibilidad |
| auth-service | Identidad, alias de acceso, permisos, sesiones, bloqueos y recuperación | El código de acceso refleja el código académico inmutable |
| users-service | Perfil, facultades y unicidad del código académico | Sin contraseñas |
| catalog-service | Ficha, ubicación, equipamiento y estado operativo solicitado | Ocupación derivada de Reservations |
| reservations-service | Admisión, agenda, bloqueos operativos y decisiones | Un recurso por reserva, un UUID por equipo físico |
| inventory-loans-service | Categorías, existencias, solicitudes y movimientos | Un préstamo puede incluir varios componentes |
| notifications-service | Plantillas, avisos privados, entregas y recordatorios | Un fallo de correo no revierte una aprobación |
| reports-service | Proyecciones agregadas y exportaciones privadas Excel/PDF | Lectura eventual con fecha de actualización |

## Elecciones y costes

- **Propuesta original:** Node.js LTS, NestJS con adaptador Fastify y TypeORM. **MVP actual:** NestJS con Express y el cliente `pg`, usando migraciones SQL explícitas para PostgreSQL y sus restricciones GiST. No habilitar sincronización automática del esquema. La capa de servicios conserva límites de dominio para permitir una evolución futura.
- **RabbitMQ** permite separar colas duraderas por consumidor, confirmar publicaciones y aislar fallos. NATS con JetStream también es viable. Priorizamos la gestión de reentregas, enrutamiento y colas de errores. Redis sirve para cuotas y distribución de invalidaciones entre réplicas. Nunca arbitra stock ni horarios.
- **pnpm workspaces y Turborepo.** Compilaciones y pruebas filtrables, un lockfile y una imagen por aplicación. Compartir contratos, configuración y telemetría. Prohibir importaciones entre aplicaciones y compartir entidades ORM.
- **Coste operativo.** Más despliegues, fallos parciales y lecturas desactualizadas. Compose reproduce las dependencias, las sagas exponen estados pendientes y cada garantía crítica queda en una sola transacción. Los servicios escalan por separado.

## Consistencia y recuperación

1. **Registro.** Auth reserva correo y alias normalizados, genera el UUID común y deja la cuenta en `provisioning`. Publica solo una referencia. Users obtiene los datos temporales cifrados por REST interno, valida y crea el perfil. Auth activa el acceso tras `ProfileCreated` y verificación del correo. `ProfileRejected` libera los alias y elimina el borrador. Reconciliar operaciones pendientes por UUID antes de compensar un timeout. Purgar borradores al resolver. La verificación del correo no acredita matrícula.
2. **Alta, mantenimiento o baja.** Catalog registra una solicitud versionada, una pendiente por recurso. Reservations bloquea su fila local de admisión, la misma que bloquea al reservar. Rechaza cierre si hay reservas vigentes o futuras que interfieren. Si acepta, actualiza la admisión y devuelve el resultado por evento. Catalog confirma o revierte la solicitud. Un recurso desconocido se considera cerrado. El cambio rige desde el commit en Reservations. La interfaz muestra el trámite pendiente hasta recibir el resultado. Inicialmente el mantenimiento es inmediato y dura hasta la reapertura.
3. **Reserva o préstamo.** Obtener el perfil vigente antes de abrir la transacción. Comparar su versión y los tres campos confirmados, guardar el snapshot del servidor, decisión, auditoría y evento juntos. Si Users falla, devolver 503 sin escribir. Una edición posterior conserva el historial.
4. **Entrega al menos una vez.** Guardar mensajes en `outbox` junto al cambio. Publicador con mensajes persistentes, enrutamiento obligatorio y [confirmaciones](https://www.rabbitmq.com/tutorials/tutorial-seven-dotnet). Marcar publicado tras confirmación y sin devolución. Consumidor guarda `inbox` y efectos locales en un commit antes del ACK. Reintentar con espera creciente, cola de errores y alerta. Ante saltos de versión, reconciliar con el dueño. Para correo usar clave de entrega en el proveedor cuando la admita. Sin ella puede duplicarse tras un fallo.
5. **Disponibilidad en vivo.** SSE público transmite invalidaciones mínimas. TanStack Query vuelve a consultar al recibirlas, reconectar o recuperar foco. Sondeo cada 30 s si se pierde el canal. Si falla una fuente, mostrar «Sin información» y deshabilitar la acción afectada. Nunca interpretar un fallo como libre o stock cero.

## Monorepo previsto

```text
apps/
  web/
    public/assets/logos/{uncp,fis}.png
    src/{app,features,components,api,stores,styles}/
  api-gateway/
  auth-service/
  users-service/
  catalog-service/
  reservations-service/
  inventory-loans-service/
  notifications-service/
  reports-service/
packages/
  contracts/src/
  observability/
  config/
infra/{postgres,rabbitmq,monitoring,k8s}/
docs/
docker-compose.yml
pnpm-workspace.yaml
turbo.json
```

Cada backend tendrá `src`, `test`, `Dockerfile` multietapa y, si persiste datos, `migrations` y `seeds` propios. Compose expondrá solo web/gateway, con PostgreSQL, RabbitMQ y Redis en red privada. Secretos inyectados por entorno. En Kubernetes, Deployments por servicio, Ingress al gateway, NetworkPolicies, secretos gestionados, migraciones como Jobs y almacenamiento con copias y restauración probada.

## Operación y pruebas

- REST interno con presupuesto inicial de 2 s por dependencia y 5 s por petición. Hasta dos reintentos con backoff y jitter dentro del presupuesto solo para lecturas o comandos idempotentes. Circuit breaker por dependencia con prueba de recuperación. `GET /health` interno para vida y `/ready` para dependencias imprescindibles.
- Logs JSON con `correlationId`, propagación W3C `traceparent` por HTTP y AMQP, trazas OpenTelemetry y métricas Prometheus internas de latencia, errores, conflictos, retraso de outbox y colas. Sin credenciales, datos académicos ni identificadores personales como etiquetas.
- Jest y Supertest por servicio, contratos OpenAPI/eventos en CI, PostgreSQL real para carreras y rollback. Casos obligatorios de invitado 401, estudiante 403 en administración, objeto ajeno 404, bloqueo, rotación/reuso y primer ingreso. Probar dos reservas simultáneas, bloques adyacentes, cierre concurrente, última unidad, devolución repetida y eventos duplicados.
- Playwright para teclado, móvil, recuperación de selección, expiración y caída parcial. Verificar que JSON, SSE y caché pública nunca contengan datos del solicitante.

## Fases y criterios de entrega

| Fase | Resultado verificable |
|---|---|
| 0 | Diseño, contratos y diagramas revisables. Sin instalación ni servidores |
| 1 | SPA Vite/React/TS con adaptadores mock y HTTP bajo la misma interfaz. Flujos públicos, privados y administrativos completos con datos ficticios |
| 2 | Workspace y Compose, gateway, registro, recuperación, sesiones y perfiles reales |
| 3 | Catálogo, agenda e inventario con migraciones, semillas, eventos y pruebas concurrentes |
| 4 | Avisos, integración, telemetría y e2e sin mocks |
| 5 | Exportaciones, despliegue y prueba de restauración |

### Dirección de interfaz para la Fase 1

Paleta propuesta, pendiente de contrastar con los logos oficiales. Fondo azul noche `#091422`, panel `#14263A`, texto `#EFF6FF`, acento turquesa `#52E0C4` y dorado `#F4C467`. Tema claro marfil con texto azul oscuro. Variables CSS y Tailwind, Space Grotesk para títulos, Inter para lectura y JetBrains Mono para horarios. Transparencia moderada, foco visible, estados con texto e icono, contraste AA y movimiento reducido con Framer Motion.

Header fijo con logos en ambos extremos, nombre y navegación central, menú compacto móvil. Vite sirve los archivos de `public` en `/assets/logos/`. Hasta recibir los PNG se mostrarán siglas accesibles. React Router con ProtectedRoute y AdminRoute, Zustand en memoria, React Hook Form y Zod. Button con seis variantes, tres tamaños, icono, carga y bloqueo. Input, Select, DatePicker, TimePicker, Modal, Card, Badge, Table, Skeleton, EmptyState, Tabs y Stepper. Sonner con cinco tipos, progreso, cierre y posición configurable. Lucide para iconos.

El visitante conserva recurso, fecha, intervalo, componentes y cantidades al abrir el modal con «Inicia sesión para continuar». Tras login se restaura el paso, se revalida disponibilidad y se pide confirmación. Solo rutas internas permitidas como destino. Limpiar datos privados y caché al cambiar de cuenta. Los mocks no ofrecerán seguridad real ni usarán credenciales de producción.
