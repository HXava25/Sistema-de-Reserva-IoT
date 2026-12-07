import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common'
import { createHash, randomBytes, randomInt } from 'node:crypto'
import nodemailer from 'nodemailer'
import type { Request, Response } from 'express'
import { Database } from '../database.js'
import { hashPassword, verifyPassword } from '../password.js'
import { isValidStudentCode } from '../validation.js'

const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000
const GENERIC_EMAIL_MESSAGE = 'Si la cuenta existe, recibirás instrucciones en tu correo.'
const dummyHash = hashPassword('not-a-real-account-password')

type Role = 'student' | 'admin'
type Principal = {
  id: string
  role: Role
  email: string | null
  username: string | null
  full_name: string | null
  student_code: string | null
  faculty_id: string | null
  active: boolean
  verified_at: Date | null
  profile_version: number
}

function hashToken(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

function token() {
  return randomBytes(32).toString('base64url')
}

function ipIdentity(request: Request) {
  return request.socket.remoteAddress || '127.0.0.1'
}

function refreshCookieName() {
  return process.env.NODE_ENV === 'production' ? '__Host-fis-refresh' : 'fis_refresh'
}

function setRefreshCookie(response: Response, value: string) {
  response.cookie(refreshCookieName(), value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: REFRESH_TTL_MS,
  })
}

function clearRefreshCookie(response: Response) {
  response.clearCookie(refreshCookieName(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
  })
}

@Injectable()
export class AuthService {
  constructor(@Inject(Database) private readonly db: Database) {}

  private validatePassword(value: string, minimum = 12) {
    if (value.length < minimum || value.length > 200)
      throw new BadRequestException(`La contraseña debe tener entre ${minimum} y 200 caracteres.`)
  }

  private async deliverAccountToken(email: string, purpose: 'verify' | 'reset', rawToken: string) {
    this.requireMailConfiguration()
    const host = process.env.SMTP_HOST!
    const from = process.env.SMTP_FROM || process.env.SMTP_USER!
    const transporter = nodemailer.createTransport({
      host,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
        : undefined,
    })
    if (purpose === 'reset') {
      await transporter.sendMail({
        from,
        to: email,
        subject: 'Código para recuperar tu contraseña FIS',
        text: `Tu código de recuperación es ${rawToken}. Caduca en 15 minutos. Si no solicitaste este cambio, ignora este correo.`,
      })
      return
    }

    const origin = (process.env.WEB_ORIGIN || 'http://127.0.0.1:5173').split(',')[0].replace(/\/$/, '')
    const url = `${origin}/verify-email?token=${encodeURIComponent(rawToken)}`
    await transporter.sendMail({
      from,
      to: email,
      subject: 'Verifica tu cuenta FIS',
      text: `Verifica tu correo abriendo este enlace (válido por 15 minutos): ${url}`,
    })
  }

  private requireMailConfiguration() {
    if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASSWORD)
      throw new ServiceUnavailableException(
        'El correo Gmail no está configurado. Define SMTP_USER y SMTP_PASSWORD con una cuenta de Google y su contraseña de aplicación en apps/api/.env.',
      )
  }

  private async enforcePublicLimit(action: string, identity: string, request: Request, maximum: number, minutes: number) {
    const ip = request.socket.remoteAddress || '127.0.0.1'
    const key = hashToken(`${action}\0${identity.trim().toLowerCase()}\0${ip}`)
    const allowed = await this.db.transaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key])
      const recent = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM public_request_limits
         WHERE request_key = $1 AND occurred_at > now() - make_interval(mins => $2)`,
        [key, minutes],
      )
      if (Number(recent.rows[0].count) >= maximum) return false
      await client.query('INSERT INTO public_request_limits (request_key) VALUES ($1)', [key])
      return true
    })
    if (!allowed) throw new HttpException('Demasiadas solicitudes. Inténtalo más tarde.', HttpStatus.TOO_MANY_REQUESTS)
  }

  async register(body: Record<string, unknown>, request: Request) {
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : ''
    const studentCode = typeof body.studentCode === 'string' ? body.studentCode.trim() : ''
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const facultyId = typeof body.facultyId === 'string' ? body.facultyId : ''
    const password = typeof body.password === 'string' ? body.password : ''
    const domain = (process.env.STUDENT_EMAIL_DOMAIN || '').trim().toLowerCase()
    this.validatePassword(password)
    if (
      fullName.length < 2 ||
      fullName.length > 160 ||
      !isValidStudentCode(studentCode) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(facultyId) ||
      (domain && !email.endsWith(`@${domain}`))
    )
      throw new BadRequestException('Revisa el nombre, código, correo y facultad.')

    const faculty = await this.db.query('SELECT id FROM faculties WHERE id = $1 AND active', [facultyId])
    if (!faculty.rowCount) throw new BadRequestException('Selecciona una facultad activa.')
    await this.enforcePublicLimit('register-ip', ipIdentity(request), request, 30, 60)
    await this.enforcePublicLimit('register-account', studentCode, request, 5, 60)
    const passwordHash = await hashPassword(password)
    try {
      await this.db.query(
        `INSERT INTO accounts (role, email, student_code, password_hash, full_name, faculty_id)
         VALUES ('student', $1, $2, $3, $4, $5)`,
        [email, studentCode, passwordHash, fullName, facultyId],
      )
      return { message: 'Cuenta creada. Ya puedes iniciar sesión.' }
    } catch (error) {
      if (typeof error === 'object' && error && 'code' in error && error.code === '23505')
        throw new ConflictException('El correo o código de estudiante ya está registrado.')
      throw error
    }
  }

  async verifyEmail(rawToken: string) {
    if (!rawToken) throw new BadRequestException('El enlace de verificación no es válido.')
    const result = await this.db.transaction(async client => {
      const match = await client.query<{ account_id: string }>(
        `SELECT account_id FROM account_tokens
         WHERE token_hash = $1 AND purpose = 'verify' AND consumed_at IS NULL
           AND expires_at > now() FOR UPDATE`,
        [hashToken(rawToken)],
      )
      if (!match.rowCount) return false
      await client.query('UPDATE account_tokens SET consumed_at = now() WHERE token_hash = $1', [hashToken(rawToken)])
      await client.query('UPDATE accounts SET verified_at = now(), version = version + 1 WHERE id = $1', [match.rows[0].account_id])
      return true
    })
    if (!result) throw new BadRequestException('El enlace de verificación venció o ya fue utilizado.')
    return { message: 'Correo verificado.' }
  }

  async sendAccountToken(emailInput: string, purpose: 'verify' | 'reset', request: Request) {
    this.requireMailConfiguration()
    const email = emailInput.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { message: GENERIC_EMAIL_MESSAGE }
    await this.enforcePublicLimit(purpose, email, request, 3, 30)
    const requiredVerification = purpose === 'verify' ? 'verified_at IS NULL' : 'TRUE'
    const result = await this.db.query<{ id: string; email: string }>(
      `SELECT id, email FROM accounts WHERE role = 'student' AND lower(email) = $1
       AND active AND ${requiredVerification}`,
      [email],
    )
    if (result.rowCount) {
      const rawToken = purpose === 'reset'
        ? randomInt(100000, 1000000).toString()
        : token()
      await this.db.query(
        'UPDATE account_tokens SET consumed_at = now() WHERE account_id = $1 AND purpose = $2 AND consumed_at IS NULL',
        [result.rows[0].id, purpose],
      )
      await this.db.query(
        `INSERT INTO account_tokens (account_id, purpose, token_hash, expires_at)
         VALUES ($1, $2, $3, now() + interval '15 minutes')`,
        [result.rows[0].id, purpose, hashToken(rawToken)],
      )
      try {
        await this.deliverAccountToken(result.rows[0].email, purpose, rawToken)
      } catch (error) {
        await this.db.query(
          'UPDATE account_tokens SET consumed_at = now() WHERE token_hash = $1 AND consumed_at IS NULL',
          [hashToken(rawToken)],
        )
        throw error
      }
    }
    return { message: GENERIC_EMAIL_MESSAGE }
  }

  async resetPassword(rawToken: string, password: string, request: Request) {
    await this.enforcePublicLimit('reset-password', ipIdentity(request), request, 10, 15)
    this.validatePassword(password)
    if (!/^\d{6}$/.test(rawToken))
      throw new BadRequestException('El código de recuperación debe tener 6 dígitos.')
    const passwordHash = await hashPassword(password)
    const accountId = await this.db.transaction(async client => {
      const match = await client.query<{ account_id: string }>(
        `SELECT account_id FROM account_tokens
         WHERE token_hash = $1 AND purpose = 'reset' AND consumed_at IS NULL
           AND expires_at > now() FOR UPDATE`,
        [hashToken(rawToken)],
      )
      if (!match.rowCount) return null
      const id = match.rows[0].account_id
      await client.query('UPDATE account_tokens SET consumed_at = now() WHERE token_hash = $1', [hashToken(rawToken)])
      await client.query('UPDATE accounts SET password_hash = $1, version = version + 1 WHERE id = $2', [passwordHash, id])
      await client.query('UPDATE sessions SET revoked_at = now() WHERE account_id = $1 AND revoked_at IS NULL', [id])
      return id
    })
    if (!accountId) throw new BadRequestException('El código de recuperación venció o ya fue utilizado.')
    return { message: 'Contraseña actualizada. Inicia sesión de nuevo.' }
  }

  async login(identifierInput: string, password: string, role: Role, request: Request, response: Response) {
    const identifier = identifierInput.trim().toLowerCase()
    const ip = request.socket.remoteAddress || '127.0.0.1'
    const loginKey = hashToken(identifier)
    const attempts = await this.db.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM login_attempts
       WHERE login_key = $1 AND ip_address = $2 AND succeeded = false
         AND occurred_at > now() - interval '15 minutes'`,
      [loginKey, ip],
    )
    if (Number(attempts.rows[0].count) >= 5)
      throw new HttpException('Demasiados intentos. Espera 15 minutos.', HttpStatus.TOO_MANY_REQUESTS)

    const accountResult = role === 'admin'
      ? await this.db.query<Principal & { password_hash: string }>(
          `SELECT id, role, username, email, full_name, student_code, faculty_id, active,
             verified_at, profile_version, password_hash
           FROM accounts WHERE role = 'admin' AND lower(username) = $1`,
          [identifier],
        )
      : await this.db.query<Principal & { password_hash: string }>(
          `SELECT id, role, username, email, full_name, student_code, faculty_id, active,
             verified_at, profile_version, password_hash
           FROM accounts WHERE role = 'student' AND lower(student_code) = $1`,
          [identifier],
        )
    const account = accountResult.rows[0]
    const validHash = account?.password_hash || await dummyHash
    const validPassword = await verifyPassword(password, validHash)
    const accepted = Boolean(account && account.active && validPassword)
    await this.db.query(
      'INSERT INTO login_attempts (login_key, ip_address, succeeded) VALUES ($1, $2, $3)',
      [loginKey, ip, accepted],
    )
    if (!accepted) {
      if (account) await this.db.query('INSERT INTO audit (actor_id, action, target, result) VALUES ($1, $2, $3, $4)', [account.id, 'login', role, 'denied'])
      throw new UnauthorizedException('Credenciales inválidas o cuenta no activa.')
    }
    await this.db.query(
      'DELETE FROM login_attempts WHERE login_key = $1 AND ip_address = $2',
      [loginKey, ip],
    )
    await this.db.query('UPDATE accounts SET last_login_at = now() WHERE id = $1', [account.id])
    await this.db.query('INSERT INTO audit (actor_id, action, target, result) VALUES ($1, $2, $3, $4)', [account.id, 'login', role, 'success'])
    const session = await this.createSession(account.id, account.role)
    setRefreshCookie(response, session.refreshToken)
    return session.body
  }

  private async createSession(accountId: string, role: Role) {
    const accessToken = token()
    const refreshToken = token()
    await this.db.transaction(async client => {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO sessions (account_id, access_hash, access_expires_at)
         VALUES ($1, $2, now() + interval '15 minutes') RETURNING id`,
        [accountId, hashToken(accessToken)],
      )
      await client.query(
        `INSERT INTO refresh_tokens (session_id, family_id, token_hash, expires_at)
         VALUES ($1, $2, $3, now() + interval '7 days')`,
        [inserted.rows[0].id, randomBytes(16).toString('hex'), hashToken(refreshToken)],
      )
    })
    return { refreshToken, body: { accessToken, role, id: accountId, initial: false } }
  }

  async authenticate(request: Request): Promise<Principal & { session_id: string }> {
    const bearer = request.headers.authorization
    const accessToken = bearer?.startsWith('Bearer ') ? bearer.slice(7) : ''
    if (!accessToken) throw new UnauthorizedException('Inicia sesión para continuar.')
    const result = await this.db.query<Principal & { session_id: string }>(
      `SELECT a.id, a.role, a.username, a.email, a.full_name, a.student_code, a.faculty_id,
         a.active, a.verified_at, a.profile_version, s.id AS session_id
       FROM sessions s JOIN accounts a ON a.id = s.account_id
       WHERE s.access_hash = $1 AND s.revoked_at IS NULL AND s.access_expires_at > now()`,
      [hashToken(accessToken)],
    )
    const principal = result.rows[0]
    if (!principal || !principal.active)
      throw new UnauthorizedException('Tu sesión venció. Inicia sesión de nuevo.')
    return principal
  }

  async refresh(request: Request, response: Response) {
    const oldToken = request.cookies?.[refreshCookieName()]
    if (!oldToken) throw new UnauthorizedException('La sesión venció. Inicia sesión de nuevo.')
    const newAccess = token()
    const newRefresh = token()
    const outcome = await this.db.transaction(async client => {
      const result = await client.query<{
        id: string; family_id: string; session_id: string; account_id: string
        role: Role; active: boolean; verified_at: Date | null; consumed_at: Date | null
        expires_at: Date
      }>(
        `SELECT r.id, r.family_id, r.session_id, r.consumed_at, r.expires_at, s.account_id,
           a.role, a.active, a.verified_at
         FROM refresh_tokens r
         JOIN sessions s ON s.id = r.session_id
         JOIN accounts a ON a.id = s.account_id
         WHERE r.token_hash = $1 FOR UPDATE OF r, s`,
        [hashToken(oldToken)],
      )
      const record = result.rows[0]
      if (!record) return null
      if (record.consumed_at) {
        await client.query(
          `UPDATE sessions SET revoked_at = now()
           WHERE id IN (SELECT session_id FROM refresh_tokens WHERE family_id = $1)`,
          [record.family_id],
        )
        return { reused: true as const }
      }
      if (new Date(record.expires_at).getTime() <= Date.now()) return null
      if (!record.active) return null
      await client.query('UPDATE refresh_tokens SET consumed_at = now() WHERE id = $1', [record.id])
      await client.query(
        `UPDATE sessions SET access_hash = $1, access_expires_at = now() + interval '15 minutes'
         WHERE id = $2`,
        [hashToken(newAccess), record.session_id],
      )
      await client.query(
        `INSERT INTO refresh_tokens (session_id, family_id, token_hash, expires_at)
         VALUES ($1, $2, $3, now() + interval '7 days')`,
        [record.session_id, record.family_id, hashToken(newRefresh)],
      )
      return { accountId: record.account_id, role: record.role }
    })
    if (!outcome || 'reused' in outcome) {
      clearRefreshCookie(response)
      throw new UnauthorizedException('La sesión venció o fue revocada. Inicia sesión de nuevo.')
    }
    setRefreshCookie(response, newRefresh)
    return { accessToken: newAccess, role: outcome.role, id: outcome.accountId, initial: false }
  }

  async logout(request: Request, response: Response) {
    const accessToken = request.headers.authorization?.replace(/^Bearer /, '')
    if (accessToken)
      await this.db.query('UPDATE sessions SET revoked_at = now() WHERE access_hash = $1', [hashToken(accessToken)])
    const refreshToken = request.cookies?.[refreshCookieName()]
    if (refreshToken) {
      await this.db.query(
        `UPDATE sessions SET revoked_at = now()
         WHERE id IN (SELECT session_id FROM refresh_tokens WHERE token_hash = $1)`,
        [hashToken(refreshToken)],
      )
    }
    clearRefreshCookie(response)
    return { message: 'Sesión cerrada.' }
  }
}
