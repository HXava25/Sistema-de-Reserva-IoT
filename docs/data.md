# Modelo PostgreSQL y reglas de integridad

> El MVP implementa estas entidades en una sola base PostgreSQL. El esquema ejecutable está en [apps/api/migrations/001_initial.sql](../apps/api/migrations/001_initial.sql); este documento conserva reglas previstas que aún pueden exceder el MVP.

En la arquitectura distribuida propuesta, cada servicio persistente tendría su base. En el MVP, estas tablas comparten la base configurada para la API. Las líneas representan FK locales. Identificadores externos son UUID sin FK. PK simple `id uuid` salvo claves indicadas. Columnas obligatorias salvo sufijo `?`. Fechas de operación `timestamptz`, cantidades enteras, versiones crecientes, textos obligatorios sin blancos. Índices en FK y filtros de historial. Bajas lógicas para preservar referencias.

## Infraestructura local

Cada base que publica tiene `outbox(event_id PK, aggregate_id, version, envelope jsonb, attempts, next_attempt_at, published_at?)` con índice parcial de pendientes. Cada suscriptor persistente tiene `inbox(consumer, event_id, processed_at)` con PK compuesta. Para comandos repetibles, `requests(actor_id, operation, key, request_hash, result_ref, expires_at)` con PK en los tres primeros campos. Registrar resultado y operación juntos.

Cada servicio guarda `audit(id, actor_id?, action, target_id?, outcome, occurred_at, correlation_id)`, índice temporal y por actor. Permitir solo inserción y lectura al rol aplicativo. Auditar también fallos en transacción separada y lecturas administrativas. El gateway envía denegaciones y accesos administrativos a Auth por canal interno durable. No guardar cuerpos ni tokens.

## Auth

```mermaid
erDiagram
  accounts ||--o{ account_roles : relates
  roles ||--o{ account_roles : relates
  roles ||--o{ role_permissions : relates
  permissions ||--o{ role_permissions : relates
  accounts ||--o{ sessions : relates
  sessions ||--|{ refresh_tokens : relates
  accounts ||--o{ challenges : relates
  accounts |o--o{ login_attempts : relates
  accounts ||--o| registration_drafts : relates
```

| Tabla | Campos y restricciones |
|---|---|
| accounts | email?, student_code?, username?, password_hash, state, verified_at?, must_change_password, failed_count ≥ 0, locked_until?, security_version |
| roles | name UNIQUE |
| permissions | name UNIQUE |
| account_roles | PK(account_id, role_id) |
| role_permissions | PK(role_id, permission_id) |
| sessions | account_id, expires_at, revoked_at? |
| refresh_tokens | session_id, digest UNIQUE, expires_at, consumed_at? |
| challenges | account_id, purpose, digest UNIQUE, expires_at, consumed_at? |
| login_attempts | account_id?, alias_hmac, occurred_at, outcome. Índice por alias y fecha |
| registration_drafts | account_id PK, ciphertext, expires_at |

UNIQUE en cada alias normalizado. CHECK estudiante con correo y código, o cuenta administrativa con username y sin código. Código sin @, normalización común y conservación de ceros iniciales. Bloqueo y rotación bajo bloqueo de fila. Desactivar una cuenta revoca sesiones e incrementa security_version.

## Users

```mermaid
erDiagram
  faculties ||--o{ profiles : relates
```

| Tabla | Campos y restricciones |
|---|---|
| faculties | name UNIQUE, active |
| profiles | id igual a sub, full_name, faculty_id, student_code UNIQUE, version |

Facultad activa al confirmar. Código inmutable en el MVP. Aplicar regex configurable en Auth y Users desde configuración versionada común. Evitar regex de coste no acotado.

## Catalog

```mermaid
erDiagram
  resources ||--o| laboratories : relates
  resources ||--o| equipment : relates
  resources ||--o{ operational_changes : relates
```

| Tabla | Campos y restricciones |
|---|---|
| resources | kind, asset_code UNIQUE, name, location, operational_state, version |
| laboratories | resource_id PK, capacity > 0, amenities text[] |
| equipment | resource_id PK, category, model |
| operational_changes | resource_id, target_state, reason, status, requested_at, resolved_at?, version |

Subtipo único compatible con kind mediante trigger diferido. Estado active, maintenance o retired. Índice UNIQUE parcial por recurso para cambios pendientes. Historial de mantenimiento desde cambios aceptados. Equipamiento descriptivo del laboratorio sin asignación implícita de equipos reservables.

## Reservations

```mermaid
erDiagram
  admission ||--o{ reservations : relates
  reservations ||--o{ reservation_history : relates
```

| Tabla | Campos y restricciones |
|---|---|
| admission | resource_id PK, kind, state, catalog_version |
| reservations | resource_id, user_id externo, snapshot, starts_at, ends_at, purpose, notes?, status, version |
| reservation_history | reservation_id, actor_id?, previous_status?, next_status, reason?, occurred_at |

Snapshot en columnas `full_name`, `faculty_id`, `faculty_name`, `student_code`, `profile_version`. Igual estructura en préstamos. Índices por (user_id, starts_at) y (status, starts_at). Estado limitado por CHECK. Todos los comandos comprueban versión y transición bajo bloqueo.

Fragmento de migración previsto sobre la tabla creada. [PostgreSQL documenta la exclusión por rango y clave](https://www.postgresql.org/docs/15/rangetypes.html).

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE reservations
  ADD CONSTRAINT valid_period CHECK (starts_at < ends_at),
  ADD CONSTRAINT no_overlap EXCLUDE USING gist (
    resource_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (status IN ('pending', 'approved'));
```

Inicio inclusivo, fin exclusivo. Dos bloques contiguos son válidos. SQLSTATE 23P01 produce 409 SLOT_CONFLICT. Verificar admisión, política y hora de la base tras adquirir el bloqueo. Propuesta configurable de 1 h a 30 días de anticipación, máximo 4 h, pasos de 30 min, zona America/Lima. Horas de apertura y feriados configurables. Guardar instantes UTC.

- Crear → pending. Admin antes del inicio → approved o rejected.
- Titular antes del inicio → cancelled desde pending o approved.
- Al inicio, pending → expired. Al fin, approved → completed.
- Un worker recuperable procesa vencimientos. Antes de comprobar conflictos se actualizan vencimientos atrasados del recurso. Ningún estado terminal se reabre.

## Inventory Loans

```mermaid
erDiagram
  categories ||--o{ components : relates
  components ||--o{ loan_items : relates
  loans ||--|{ loan_items : relates
  components ||--o{ stock_movements : relates
  loans |o--o{ stock_movements : relates
```

| Tabla | Campos y restricciones |
|---|---|
| categories | name UNIQUE, active |
| components | category_id, sku UNIQUE, name, total, available, threshold ≥ 0, active, version |
| loans | user_id externo, snapshot, starts_at, ends_at, purpose, notes?, status, delivered_at?, returned_at?, version |
| loan_items | PK(loan_id, component_id), quantity > 0 |
| stock_movements | component_id, loan_id?, kind, delta, actor_id?, occurred_at, reason |

CHECK 0 ≤ available ≤ total, starts_at < ends_at y catálogo cerrado de estados. Índices por titular y fecha, estado y vencimiento. UNIQUE(loan_id, component_id, kind) para asignación y liberación. Sin devoluciones parciales en el MVP.

- Crear → pending con intervalo futuro y líneas distintas. Validar disponibilidad actual sin descontar. Admin antes del inicio → rejected o approved. Aprobar descuenta todas las líneas.
- Titular cancela pending o approved antes de entrega. Al inicio expira pending. Al fin expira approved sin retiro. Cancelar o expirar approved libera stock.
- Admin durante el intervalo → delivered desde approved. Al vencimiento → overdue sin liberar unidades. Admin registra returned desde delivered u overdue y libera una sola vez.
- Bloquear préstamo y luego componentes en orden UUID con FOR UPDATE. Revalidar plazos, estado, versión y disponibilidad. Si falla una línea, rollback total. Cambio, movimientos, auditoría y outbox en el mismo commit. Ajustes modifican total y disponible por el mismo delta, con motivo obligatorio. Impedir baja con unidades asignadas. StockLow al cruzar el umbral hacia abajo.

La aprobación inmoviliza unidades desde ese momento aunque el retiro sea futuro. Se sacrifica utilización para evitar prometer devoluciones inciertas.

## Notifications

```mermaid
erDiagram
  templates ||--o{ deliveries : relates
  notices ||--o{ deliveries : relates
```

| Tabla | Campos y restricciones |
|---|---|
| templates | key, locale, version, body. UNIQUE(key, locale, version) |
| notices | recipient_id, source_id, kind, scheduled_at, read_at?, state |
| deliveries | notice_id, template_id, channel, attempts, next_attempt_at?, sent_at?, provider_ref? |

UNIQUE(source_id, recipient_id, kind, scheduled_at) y UNIQUE(notice_id, channel). Índice de envíos pendientes. Cancelar recordatorios obsoletos y verificar estado antes de enviar. Auth envía enlaces de recuperación y verificación mediante su propio worker y almacenamiento temporal cifrado.

## Reports · fase 5

```mermaid
erDiagram
  exports ||--o| export_files : relates
```

| Tabla | Campos y restricciones |
|---|---|
| daily_metrics | PK(day, resource_id, metric), value |
| exports | requested_by, filters, format, status, created_at |
| export_files | export_id PK, object_key UNIQUE, expires_at |

daily_metrics es independiente. Agregados sin snapshots. Archivos privados con caducidad y descarga autorizada.

## Semillas previstas

| Dueño | Contenido inicial |
|---|---|
| Auth | Roles student y admin, permisos del contrato. CLI idempotente con ADMIN_USERNAME y ADMIN_INITIAL_PASSWORD desde secretos. Fallar si faltan o son débiles, usar Argon2id, exigir cambio y nunca sobrescribir una cuenta existente |
| Users | Catálogo versionado desde el [directorio de facultades UNCP](https://uncp.edu.pe/pregrado/facultades/), validado por secretaría antes de producción |
| Catalog | El arranque local activa el catálogo inicial para permitir reservas y préstamos; ubicación, aforo y stock siguen siendo provisionales y requieren confirmación física |
| Inventory | Las cantidades iniciales son referencias heredadas de la demo o propuestas; el administrador debe confirmarlas antes de activar préstamos |
| Notifications | Plantillas es-PE de confirmación, decisión, recordatorio, vencimiento y stock bajo |
| Reservations y Reports | Sin historial ficticio en producción |

La regex y los dominios oficiales están pendientes de validación institucional. En demo usar `^[0-9]{8,12}$` y correo sin restricción de dominio; el registro actual no verifica el correo. Producción exige confirmar una política de alta y recuperación.
