CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS faculties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role text NOT NULL CHECK (role IN ('student', 'admin')),
  username text,
  email text,
  student_code text,
  password_hash text NOT NULL,
  full_name text,
  faculty_id uuid REFERENCES faculties(id),
  active boolean NOT NULL DEFAULT true,
  verified_at timestamptz,
  profile_version integer NOT NULL DEFAULT 1 CHECK (profile_version > 0),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz,
  CHECK (
    (role = 'student' AND username IS NULL AND email IS NOT NULL AND student_code IS NOT NULL
      AND full_name IS NOT NULL AND faculty_id IS NOT NULL)
    OR
    (role = 'admin' AND username IS NOT NULL AND email IS NULL AND student_code IS NULL
      AND full_name IS NULL AND faculty_id IS NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS accounts_email_unique ON accounts (lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS accounts_code_unique ON accounts (lower(student_code)) WHERE student_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS accounts_username_unique ON accounts (lower(username)) WHERE username IS NOT NULL;

CREATE TABLE IF NOT EXISTS account_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('verify', 'reset')),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS account_tokens_lookup ON account_tokens (token_hash, purpose, expires_at);

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  access_hash text NOT NULL UNIQUE,
  access_expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_account_idx ON sessions (account_id, revoked_at);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  family_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS refresh_family_idx ON refresh_tokens (family_id);

CREATE TABLE IF NOT EXISTS login_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  login_key text NOT NULL,
  ip_address inet NOT NULL,
  succeeded boolean NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_window_idx ON login_attempts (login_key, ip_address, occurred_at DESC);

CREATE TABLE IF NOT EXISTS public_request_limits (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_key text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS public_request_limits_window_idx ON public_request_limits (request_key, occurred_at DESC);

CREATE TABLE IF NOT EXISTS assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('laboratories', 'equipment', 'components')),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  location text NOT NULL DEFAULT '',
  capacity integer NOT NULL DEFAULT 1 CHECK (capacity > 0),
  details text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT '',
  available integer NOT NULL DEFAULT 0 CHECK (available >= 0),
  total integer NOT NULL DEFAULT 0 CHECK (total >= available),
  threshold integer NOT NULL DEFAULT 0 CHECK (threshold >= 0),
  state text NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'maintenance', 'retired')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assets_kind_state_idx ON assets (kind, state, name);

CREATE TABLE IF NOT EXISTS reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id uuid NOT NULL REFERENCES assets(id),
  user_id uuid NOT NULL REFERENCES accounts(id),
  applicant jsonb NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  purpose text NOT NULL,
  notes text,
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'expired', 'completed')),
  reason text,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (starts_at < ends_at),
  EXCLUDE USING gist (
    resource_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (status IN ('pending', 'approved'))
);
CREATE INDEX IF NOT EXISTS reservations_user_start_idx ON reservations (user_id, starts_at DESC);
CREATE INDEX IF NOT EXISTS reservations_status_start_idx ON reservations (status, starts_at);

CREATE TABLE IF NOT EXISTS loans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES accounts(id),
  applicant jsonb NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  purpose text NOT NULL,
  notes text,
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'expired', 'delivered', 'returned', 'overdue')),
  reason text,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (starts_at < ends_at)
);
CREATE INDEX IF NOT EXISTS loans_user_start_idx ON loans (user_id, starts_at DESC);
CREATE INDEX IF NOT EXISTS loans_status_end_idx ON loans (status, ends_at);

CREATE TABLE IF NOT EXISTS loan_items (
  loan_id uuid NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  component_id uuid NOT NULL REFERENCES assets(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (loan_id, component_id)
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  component_id uuid NOT NULL REFERENCES assets(id),
  loan_id uuid REFERENCES loans(id),
  delta integer NOT NULL,
  reason text NOT NULL,
  actor_id uuid REFERENCES accounts(id),
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  action text NOT NULL,
  target text NOT NULL DEFAULT '',
  result text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_time_idx ON audit (occurred_at DESC);

-- Seeded as maintenance; migration 002 activates this initial catalog.
INSERT INTO assets (
  kind, code, name, location, capacity, details, category,
  available, total, threshold, state
) VALUES
  ('laboratories', 'LAB-01', 'Laboratorio de Computación', 'Por confirmar', 32, 'PCs Core i7 y proyector. Confirmar ubicación y aforo.', '', 1, 1, 0, 'maintenance'),
  ('laboratories', 'LAB-02', 'Laboratorio de Redes', 'Por confirmar', 24, 'Switches y routers para prácticas. Confirmar modelos, ubicación y aforo.', '', 1, 1, 0, 'maintenance'),
  ('laboratories', 'LAB-03', 'Laboratorio de Electrónica', 'Por confirmar', 20, 'Osciloscopios y fuentes DC. Confirmar equipos, ubicación y aforo.', '', 1, 1, 0, 'maintenance'),
  ('laboratories', 'LAB-04', 'Laboratorio de Desarrollo de Software', 'Por confirmar', 30, 'PCs de desarrollo y pizarra. Confirmar ubicación y aforo.', '', 1, 1, 0, 'maintenance'),
  ('laboratories', 'LAB-05', 'Laboratorio de Robótica', 'Por confirmar', 18, 'Brazos robóticos e impresora 3D. Confirmar equipos, ubicación y aforo.', '', 1, 1, 0, 'maintenance'),
  ('laboratories', 'LAB-06', 'Laboratorio de Inteligencia Artificial', 'Por confirmar', 24, 'Estaciones de cómputo. Confirmar equipos, ubicación y aforo.', '', 1, 1, 0, 'maintenance'),

  ('equipment', 'EQ-01', 'Osciloscopio digital', 'Por confirmar', 1, 'Rigol DS1054Z (modelo de referencia; confirmar).', 'Medición', 1, 1, 0, 'maintenance'),
  ('equipment', 'EQ-02', 'Proyector multimedia', 'Por confirmar', 1, 'Epson X49 (modelo de referencia; confirmar).', 'Audiovisual', 1, 1, 0, 'maintenance'),
  ('equipment', 'EQ-03', 'Multímetro', 'Por confirmar', 1, 'Fluke 117 (modelo de referencia; confirmar).', 'Medición', 1, 1, 0, 'maintenance'),
  ('equipment', 'EQ-04', 'Laptop', 'Por confirmar', 1, 'ThinkPad T14 (modelo de referencia; confirmar).', 'Cómputo', 1, 1, 0, 'maintenance'),
  ('equipment', 'EQ-05', 'Fuente regulable', 'Por confirmar', 1, 'Riden RD6006 (modelo de referencia; confirmar).', 'Electrónica', 1, 1, 0, 'maintenance'),
  ('equipment', 'EQ-06', 'Impresora 3D', 'Por confirmar', 1, 'Ender 3 (modelo de referencia; confirmar).', 'Fabricación', 1, 1, 0, 'maintenance'),
  ('equipment', 'EQ-07', 'Analizador lógico', 'Por confirmar', 1, 'Saleae Logic (modelo de referencia; confirmar).', 'Medición', 1, 1, 0, 'maintenance'),
  ('equipment', 'EQ-08', 'Cámara digital', 'Por confirmar', 1, 'Canon EOS (modelo de referencia; confirmar).', 'Audiovisual', 1, 1, 0, 'maintenance'),
  ('equipment', 'EQ-09', 'Router inalámbrico', 'Por confirmar', 1, 'Equipo para prácticas de configuración de redes.', 'Redes', 1, 1, 0, 'maintenance'),
  ('equipment', 'EQ-10', 'Switch administrable de 24 puertos', 'Por confirmar', 1, 'Equipo para prácticas de switching y VLAN.', 'Redes', 1, 1, 0, 'maintenance'),
  ('equipment', 'EQ-11', 'Punto de acceso Wi-Fi', 'Por confirmar', 1, 'Equipo para prácticas de redes inalámbricas.', 'Redes', 1, 1, 0, 'maintenance'),
  ('equipment', 'EQ-12', 'Kit Raspberry Pi', 'Por confirmar', 1, 'Placa, fuente y accesorios para prácticas de sistemas embebidos.', 'Computación', 1, 1, 0, 'maintenance'),
  ('equipment', 'EQ-13', 'Estación de soldadura', 'Por confirmar', 1, 'Estación para prácticas de montaje electrónico.', 'Electrónica', 1, 1, 0, 'maintenance'),
  ('equipment', 'EQ-14', 'Kit de crimpado RJ45', 'Por confirmar', 1, 'Herramientas para armado y mantenimiento de cableado de red.', 'Redes', 1, 1, 0, 'maintenance'),

  ('components', 'CE-01', 'Arduino Uno R3', 'Almacén por confirmar', 1, 'Stock de referencia; confirmar físicamente.', 'Placas', 8, 8, 3, 'maintenance'),
  ('components', 'CE-02', 'Sensor ultrasónico', 'Almacén por confirmar', 1, 'Stock de referencia; confirmar físicamente.', 'Sensores', 12, 12, 3, 'maintenance'),
  ('components', 'CE-03', 'Resistencia 220 Ω', 'Almacén por confirmar', 1, 'Stock de referencia; confirmar físicamente.', 'Pasivos', 100, 100, 3, 'maintenance'),
  ('components', 'CE-04', 'Protoboard', 'Almacén por confirmar', 1, 'Stock de referencia; confirmar físicamente.', 'Conexión', 15, 15, 3, 'maintenance'),
  ('components', 'CE-05', 'ESP32', 'Almacén por confirmar', 1, 'Stock de referencia; confirmar físicamente.', 'Placas', 6, 6, 3, 'maintenance'),
  ('components', 'CE-06', 'Sensor de humedad', 'Almacén por confirmar', 1, 'Sin stock cargado; confirmar disponibilidad.', 'Sensores', 0, 0, 3, 'maintenance'),
  ('components', 'CE-07', 'Cable Dupont', 'Almacén por confirmar', 1, 'Stock de referencia; confirmar físicamente.', 'Conexión', 50, 50, 3, 'maintenance'),
  ('components', 'CE-08', 'Diodo LED', 'Almacén por confirmar', 1, 'Stock de referencia; confirmar físicamente.', 'Semiconductores', 42, 42, 3, 'maintenance'),
  ('components', 'CE-09', 'Módulo controlador de motores L298N', 'Almacén por confirmar', 1, 'Stock propuesto; confirmar físicamente.', 'Actuadores', 8, 8, 3, 'maintenance'),
  ('components', 'CE-10', 'Servomotor SG90', 'Almacén por confirmar', 1, 'Stock propuesto; confirmar físicamente.', 'Actuadores', 10, 10, 3, 'maintenance'),
  ('components', 'CE-11', 'Sensor de temperatura y humedad DHT11', 'Almacén por confirmar', 1, 'Stock propuesto; confirmar físicamente.', 'Sensores', 10, 10, 3, 'maintenance'),
  ('components', 'CE-12', 'Módulo relé de 5 V', 'Almacén por confirmar', 1, 'Stock propuesto; confirmar físicamente.', 'Electrónica', 8, 8, 3, 'maintenance'),
  ('components', 'CE-13', 'Motor DC con reductora', 'Almacén por confirmar', 1, 'Stock propuesto; confirmar físicamente.', 'Actuadores', 10, 10, 3, 'maintenance'),
  ('components', 'CE-14', 'Resistencia 1 kΩ', 'Almacén por confirmar', 1, 'Stock propuesto; confirmar físicamente.', 'Pasivos', 100, 100, 3, 'maintenance'),
  ('components', 'CE-15', 'Transistor 2N2222', 'Almacén por confirmar', 1, 'Stock propuesto; confirmar físicamente.', 'Semiconductores', 25, 25, 3, 'maintenance'),
  ('components', 'CE-16', 'Cable de red UTP Cat 6', 'Almacén por confirmar', 1, 'Stock propuesto; confirmar físicamente.', 'Redes', 20, 20, 3, 'maintenance'),
  ('components', 'CE-17', 'LED RGB', 'Almacén por confirmar', 1, 'Stock propuesto; confirmar físicamente.', 'Semiconductores', 25, 25, 3, 'maintenance')
ON CONFLICT (code) DO NOTHING;
