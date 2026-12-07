import 'dotenv/config'
import pg from 'pg'
import { hashPassword } from './password.js'

const username = process.env.ADMIN_USERNAME?.trim()
const password = process.env.ADMIN_INITIAL_PASSWORD
if (
  !username ||
  !password ||
  password.length < 16 ||
  password.startsWith('REPLACE_')
) {
  throw new Error('Configura ADMIN_USERNAME y ADMIN_INITIAL_PASSWORD (mínimo 16 caracteres) en apps/api/.env.')
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
try {
  const exists = await pool.query("SELECT id FROM accounts WHERE role = 'admin' LIMIT 1")
  if (exists.rowCount) throw new Error('Ya existe una cuenta administradora; no se modificó.')
  const hash = await hashPassword(password)
  await pool.query(
    "INSERT INTO accounts (role, username, password_hash, verified_at) VALUES ('admin', $1, $2, now())",
    [username, hash],
  )
  console.log(`Administrador "${username}" creado en PostgreSQL.`)
} finally {
  await pool.end()
}
