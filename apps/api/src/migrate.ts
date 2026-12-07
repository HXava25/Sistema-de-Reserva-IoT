import 'dotenv/config'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import pg from 'pg'

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const client = await pool.connect()
const migrationFiles = ['001_initial.sql', '002_activate_initial_catalog.sql']
let lockAcquired = false
try {
  await client.query('SELECT pg_advisory_lock($1)', [810042])
  lockAcquired = true
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `)
  for (const name of migrationFiles) {
    const applied = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [name])
    if (applied.rowCount) continue
    const sql = await readFile(resolve('migrations', name), 'utf8')
    await client.query('BEGIN')
    try {
      await client.query(sql)
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name])
      await client.query('COMMIT')
      console.log(`Migración aplicada: ${name}`)
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    }
  }
  const names = [
    'Ingeniería de Sistemas', 'Administración de Empresas', 'Agronomía',
    'Antropología', 'Arquitectura', 'Ciencias Agrarias', 'Ciencias Aplicadas',
    'Ciencias de la Comunicación', 'Ciencias Forestales y del Ambiente',
    'Contabilidad', 'Derecho y Ciencias Políticas', 'Economía', 'Educación',
    'Enfermería', 'Ingeniería Civil', 'Ingeniería de Minas',
    'Ingeniería Eléctrica y Electrónica', 'Ingeniería en Industrias Alimentarias',
    'Ingeniería Mecánica', 'Ingeniería Metalúrgica y de Materiales',
    'Ingeniería Química', 'Medicina Humana', 'Sociología', 'Trabajo Social', 'Zootecnia',
  ]
  for (const name of names)
    await client.query('INSERT INTO faculties (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [name])
  console.log('Migraciones completadas; facultades y catálogo disponibles.')
} finally {
  try {
    if (lockAcquired) await client.query('SELECT pg_advisory_unlock($1)', [810042])
  } finally {
    client.release()
    await pool.end()
  }
}
