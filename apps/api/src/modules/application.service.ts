import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  PreconditionFailedException,
  UnauthorizedException,
} from '@nestjs/common'
import type { Request } from 'express'
import type { PoolClient, QueryResultRow } from 'pg'
import { Database } from '../database.js'
import { AuthService } from './auth.service.js'
import { isValidOperatingInterval } from '../validation.js'

export type User = Awaited<ReturnType<AuthService['authenticate']>>
type Kind = 'laboratories' | 'equipment' | 'components'
type AssetRow = QueryResultRow & {
  id: string; kind: Kind; code: string; name: string; location: string; capacity: number
  details: string; category: string; available: number; total: number; threshold: number
  state: 'active' | 'maintenance' | 'retired'; version: number
}

const kinds: Kind[] = ['laboratories', 'equipment', 'components']
const policies = () => ({
  pattern: process.env.STUDENT_CODE_PATTERN || '^[0-9]+[A-Za-z]$',
  domain: process.env.STUDENT_EMAIL_DOMAIN || '',
  minHours: Number(process.env.MIN_RESERVATION_HOURS || 1),
  maxDays: Number(process.env.MAX_RESERVATION_DAYS || 30),
  maxHours: Number(process.env.MAX_RESERVATION_HOURS || 4),
})

function assertRole(user: User, role: 'student' | 'admin') {
  if (user.role !== role) throw new ForbiddenException('No tienes permiso para esta acción.')
}

function iso(value: unknown) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value)))
    throw new BadRequestException('La fecha no es válida.')
  return new Date(value).toISOString()
}

function toAsset(row: AssetRow) {
  return {
    id: row.id, kind: row.kind, code: row.code, name: row.name,
    location: row.location, capacity: row.capacity, details: row.details,
    category: row.category, available: row.available, total: row.total,
    threshold: row.threshold, state: row.state, version: row.version,
  }
}

@Injectable()
export class ApplicationService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  policies() {
    return policies()
  }

  async health() {
    await this.db.query('SELECT 1')
    return { status: 'ok' }
  }

  async faculties() {
    return (await this.db.query('SELECT id, name FROM faculties WHERE active ORDER BY name')).rows
  }

  async authenticate(request: Request) {
    return this.auth.authenticate(request)
  }

  async listAssets(kind: string) {
    if (!kinds.includes(kind as Kind)) throw new NotFoundException('Catálogo no encontrado.')
    const result = await this.db.query<AssetRow>(
      `SELECT * FROM assets WHERE kind = $1 AND state <> 'retired' ORDER BY name`,
      [kind],
    )
    return result.rows.map(toAsset)
  }

  async privateAssets(user: User, kind: string) {
    assertRole(user, 'admin')
    return this.listAssets(kind)
  }

  async availability(resourceId: string, from: string, to: string) {
    const start = new Date(iso(from))
    const end = new Date(iso(to))
    if (start >= end || end.getTime() - start.getTime() > 7 * 86400000)
      throw new BadRequestException('El intervalo de consulta no es válido.')
    const asset = await this.db.query<{ id: string; state: string }>(
      "SELECT id, state FROM assets WHERE id = $1 AND kind IN ('laboratories', 'equipment') AND state <> 'retired'",
      [resourceId],
    )
    if (!asset.rowCount) throw new NotFoundException('Recurso no encontrado.')
    const reservations = await this.db.query<{ starts_at: Date; ends_at: Date }>(
      `SELECT starts_at, ends_at FROM reservations
       WHERE resource_id = $1 AND status IN ('pending', 'approved')
         AND starts_at < $3 AND ends_at > $2`,
      [resourceId, start, end],
    )
    const blocks = []
    for (let cursor = start; cursor < end && blocks.length < 336; cursor = new Date(cursor.getTime() + 30 * 60000)) {
      const blockEnd = new Date(Math.min(cursor.getTime() + 30 * 60000, end.getTime()))
      const occupied = !isValidOperatingInterval(cursor, blockEnd, true) ||
        asset.rows[0].state !== 'active' || reservations.rows.some(
        row => row.starts_at < blockEnd && row.ends_at > cursor,
      )
      blocks.push({
        startsAt: cursor.toISOString(),
        endsAt: blockEnd.toISOString(),
        state: occupied ? 'busy' : 'free',
      })
    }
    return { resourceId, blocks }
  }

  async profile(user: User) {
    if (user.role !== 'student') throw new ForbiddenException('No tienes perfil de estudiante.')
    const result = await this.db.query(
      `SELECT a.id, a.full_name AS "fullName", a.faculty_id AS "facultyId",
         a.student_code AS "studentCode", a.profile_version AS "profileVersion",
         a.email, a.active, f.name AS "facultyName"
       FROM accounts a JOIN faculties f ON f.id = a.faculty_id WHERE a.id = $1`,
      [user.id],
    )
    if (!result.rowCount) throw new NotFoundException('Perfil no encontrado.')
    return result.rows[0]
  }

  async updateProfile(user: User, body: Record<string, unknown>, version: string | undefined) {
    assertRole(user, 'student')
    const current = await this.db.query<{ profile_version: number }>(
      'SELECT profile_version FROM accounts WHERE id = $1',
      [user.id],
    )
    this.checkVersion(current.rows[0]?.profile_version, version)
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : ''
    const facultyId = typeof body.facultyId === 'string' ? body.facultyId : ''
    if (fullName.length < 2 || fullName.length > 160)
      throw new BadRequestException('El nombre debe tener entre 2 y 160 caracteres.')
    const changed = await this.db.query(
      `UPDATE accounts SET full_name = $1, faculty_id = $2,
       profile_version = profile_version + 1, version = version + 1
       WHERE id = $3 AND EXISTS (SELECT 1 FROM faculties WHERE id = $2 AND active)
       RETURNING id`,
      [fullName, facultyId, user.id],
    )
    if (!changed.rowCount) throw new BadRequestException('Selecciona una facultad activa.')
    return this.profile(user)
  }

  async students(user: User) {
    assertRole(user, 'admin')
    const result = await this.db.query(
      `SELECT a.id, a.full_name AS "fullName", a.faculty_id AS "facultyId",
         a.student_code AS "studentCode", a.profile_version AS "profileVersion",
         a.email, a.active, f.name AS "facultyName"
       FROM accounts a JOIN faculties f ON f.id = a.faculty_id
       WHERE a.role = 'student' ORDER BY a.full_name`,
    )
    return result.rows
  }

  async editStudent(user: User, id: string, body: Record<string, unknown>, version?: string) {
    assertRole(user, 'admin')
    const name = typeof body.fullName === 'string' ? body.fullName.trim() : ''
    const facultyId = typeof body.facultyId === 'string' ? body.facultyId : ''
    if (name.length < 2 || name.length > 160) throw new BadRequestException('Nombre inválido.')
    const current = await this.db.query<{ profile_version: number }>(
      "SELECT profile_version FROM accounts WHERE id = $1 AND role = 'student'",
      [id],
    )
    if (!current.rowCount) throw new NotFoundException('Estudiante no encontrado.')
    this.checkVersion(current.rows[0].profile_version, version)
    const changed = await this.db.query(
      `UPDATE accounts SET full_name = $1, faculty_id = $2,
       profile_version = profile_version + 1, version = version + 1
       WHERE id = $3 AND EXISTS (SELECT 1 FROM faculties WHERE id = $2 AND active)`,
      [name, facultyId, id],
    )
    if (!changed.rowCount) throw new BadRequestException('Selecciona una facultad activa.')
    await this.writeAudit(user.id, 'student.update', id, 'success')
    return { message: 'Perfil actualizado.' }
  }

  async studentState(user: User, id: string, action: string, body: Record<string, unknown>, version?: string) {
    assertRole(user, 'admin')
    if (!['activate', 'suspend'].includes(action)) throw new NotFoundException()
    const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
    if (reason.length < 2 || reason.length > 300) throw new BadRequestException('Indica el motivo.')
    const current = await this.db.query<{ profile_version: number }>(
      "SELECT profile_version FROM accounts WHERE id = $1 AND role = 'student'",
      [id],
    )
    if (!current.rowCount) throw new NotFoundException('Estudiante no encontrado.')
    this.checkVersion(current.rows[0].profile_version, version)
    await this.db.transaction(async client => {
      await client.query(
        'UPDATE accounts SET active = $1, version = version + 1, profile_version = profile_version + 1 WHERE id = $2',
        [action === 'activate', id],
      )
      if (action === 'suspend')
        await client.query('UPDATE sessions SET revoked_at = now() WHERE account_id = $1 AND revoked_at IS NULL', [id])
      await client.query(
        'INSERT INTO audit (actor_id, action, target, result) VALUES ($1, $2, $3, $4)',
        [user.id, `student.${action}`, `${id}: ${reason}`, 'success'],
      )
    })
    return { message: 'Acceso actualizado.' }
  }

  private checkVersion(current: number | undefined, header: string | undefined) {
    if (current === undefined) throw new NotFoundException('Registro no encontrado.')
    if (header === undefined) throw new BadRequestException('Falta la versión del registro.')
    if (Number(header) !== current) throw new PreconditionFailedException('Los datos cambiaron. Recarga e inténtalo de nuevo.')
  }

  private async applicant(user: User, provided: unknown, client?: PoolClient) {
    assertRole(user, 'student')
    const query = `SELECT a.id, a.full_name, a.faculty_id, a.student_code, a.profile_version,
      f.name AS faculty_name, a.active FROM accounts a
      JOIN faculties f ON f.id = a.faculty_id WHERE a.id = $1 AND a.role = 'student'`
    const result = client
      ? await client.query(query, [user.id])
      : await this.db.query(query, [user.id])
    const p = result.rows[0]
    if (!p || !p.active) throw new UnauthorizedException('La cuenta no está activa.')
    const source = provided && typeof provided === 'object' ? provided as Record<string, unknown> : {}
    if (
      source.fullName !== p.full_name || source.facultyId !== p.faculty_id ||
      source.studentCode !== p.student_code || source.profileVersion !== p.profile_version
    ) throw new ConflictException('Los datos de perfil cambiaron. Confírmalos nuevamente.')
    return {
      fullName: p.full_name,
      facultyId: p.faculty_id,
      facultyName: p.faculty_name,
      studentCode: p.student_code,
      profileVersion: p.profile_version,
    }
  }

  private checkRequestTime(startsAt: Date, endsAt: Date, kind: 'reservation' | 'loan') {
    const now = Date.now()
    const hoursAhead = (startsAt.getTime() - now) / 3600000
    const policy = policies()
    if (startsAt >= endsAt || hoursAhead <= 0)
      throw new BadRequestException('El intervalo debe ser futuro y válido.')
    if (kind === 'reservation' && (
      hoursAhead < policy.minHours || hoursAhead > policy.maxDays * 24 ||
      endsAt.getTime() - startsAt.getTime() > policy.maxHours * 3600000 ||
      !isValidOperatingInterval(startsAt, endsAt, true)
    )) throw new BadRequestException('El intervalo excede las políticas de reserva.')
    if (kind === 'loan' && !isValidOperatingInterval(startsAt, endsAt, false))
      throw new BadRequestException('El préstamo debe iniciar y terminar en días hábiles, entre 08:30–18:00 y avanzar en bloques de 30 minutos.')
  }

  async createReservation(user: User, body: Record<string, unknown>) {
    const startsAt = new Date(iso(body.startsAt))
    const endsAt = new Date(iso(body.endsAt))
    this.checkRequestTime(startsAt, endsAt, 'reservation')
    const resourceId = typeof body.resourceId === 'string' ? body.resourceId : ''
    const purpose = typeof body.purpose === 'string' ? body.purpose.trim() : ''
    const notes = typeof body.notes === 'string' ? body.notes.trim() : null
    if (purpose.length < 3 || purpose.length > 300 || (notes?.length || 0) > 1000)
      throw new BadRequestException('Revisa el motivo y las observaciones.')
    return this.db.transaction(async client => {
      const applicant = await this.applicant(user, body.applicant, client)
      const asset = await client.query<{ name: string; state: string; kind: string }>(
        "SELECT name, state, kind FROM assets WHERE id = $1 AND kind <> 'components'",
        [resourceId],
      )
      if (!asset.rowCount) throw new NotFoundException('Recurso no encontrado.')
      if (asset.rows[0].state !== 'active') throw new ConflictException('El recurso no está disponible.')
      try {
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO reservations (resource_id, user_id, applicant, starts_at, ends_at, purpose, notes, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending') RETURNING id`,
          [resourceId, user.id, applicant, startsAt, endsAt, purpose, notes],
        )
        await client.query(
          'INSERT INTO audit (actor_id, action, target, result) VALUES ($1, $2, $3, $4)',
          [user.id, 'reservation.create', inserted.rows[0].id, 'success'],
        )
        return this.getEntry(client, 'reservation', inserted.rows[0].id)
      } catch (error) {
        if (typeof error === 'object' && error && 'code' in error && error.code === '23P01')
          throw new ConflictException('Ese horario ya está reservado.')
        throw error
      }
    })
  }

  async createLoan(user: User, body: Record<string, unknown>) {
    const startsAt = new Date(iso(body.startsAt))
    const endsAt = new Date(iso(body.endsAt))
    this.checkRequestTime(startsAt, endsAt, 'loan')
    const purpose = typeof body.purpose === 'string' ? body.purpose.trim() : ''
    const notes = typeof body.notes === 'string' ? body.notes.trim() : null
    const items = Array.isArray(body.items) ? body.items as { componentId?: unknown; quantity?: unknown }[] : []
    if (purpose.length < 3 || purpose.length > 300 || (notes?.length || 0) > 1000)
      throw new BadRequestException('Revisa el motivo y las observaciones.')
    if (!items.length || items.length > 50 || new Set(items.map(i => i.componentId)).size !== items.length)
      throw new BadRequestException('Revisa los componentes del préstamo.')
    for (const item of items)
      if (typeof item.componentId !== 'string' || !Number.isSafeInteger(item.quantity) || Number(item.quantity) < 1)
        throw new BadRequestException('Cantidad de componente inválida.')
    return this.db.transaction(async client => {
      const applicant = await this.applicant(user, body.applicant, client)
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO loans (user_id, applicant, starts_at, ends_at, purpose, notes, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending') RETURNING id`,
        [user.id, applicant, startsAt, endsAt, purpose, notes],
      )
      const id = inserted.rows[0].id
      for (const item of items) {
        const asset = await client.query<{ id: string; kind: string; state: string; available: number }>(
          "SELECT id, kind, state, available FROM assets WHERE id = $1 FOR UPDATE",
          [item.componentId],
        )
        if (!asset.rowCount || asset.rows[0].kind !== 'components' || asset.rows[0].state !== 'active')
          throw new ConflictException('Uno de los componentes no está disponible.')
        if (Number(item.quantity) > asset.rows[0].available)
          throw new ConflictException('Stock insuficiente.')
        await client.query('INSERT INTO loan_items (loan_id, component_id, quantity) VALUES ($1, $2, $3)', [id, item.componentId, item.quantity])
      }
      await client.query('INSERT INTO audit (actor_id, action, target, result) VALUES ($1, $2, $3, $4)', [user.id, 'loan.create', id, 'success'])
      return this.getEntry(client, 'loan', id)
    })
  }

  private async getEntry(client: PoolClient, kind: 'reservation' | 'loan', id: string, userId?: string) {
    if (kind === 'reservation') {
      const result = await client.query(
        `SELECT r.*, a.name AS label FROM reservations r JOIN assets a ON a.id = r.resource_id
         WHERE r.id = $1 AND ($2::uuid IS NULL OR r.user_id = $2)`,
        [id, userId || null],
      )
      if (!result.rowCount) throw new NotFoundException('Solicitud no encontrada.')
      const row = result.rows[0]
      return {
        id: row.id, userId: row.user_id, resourceId: row.resource_id, applicant: row.applicant,
        startsAt: new Date(row.starts_at).toISOString(), endsAt: new Date(row.ends_at).toISOString(),
        purpose: row.purpose, notes: row.notes, status: row.status, reason: row.reason,
        version: row.version, label: row.label,
      }
    }
    const result = await client.query(
      `SELECT l.*, string_agg(a.name || ' × ' || li.quantity, ', ' ORDER BY a.name) AS label,
         json_agg(json_build_object('componentId', li.component_id, 'quantity', li.quantity)) AS items
       FROM loans l JOIN loan_items li ON li.loan_id = l.id JOIN assets a ON a.id = li.component_id
       WHERE l.id = $1 AND ($2::uuid IS NULL OR l.user_id = $2)
       GROUP BY l.id`,
      [id, userId || null],
    )
    if (!result.rowCount) throw new NotFoundException('Solicitud no encontrada.')
    const row = result.rows[0]
    return {
      id: row.id, userId: row.user_id, items: row.items, applicant: row.applicant,
      startsAt: new Date(row.starts_at).toISOString(), endsAt: new Date(row.ends_at).toISOString(),
      purpose: row.purpose, notes: row.notes, status: row.status, reason: row.reason,
      version: row.version, label: row.label,
    }
  }

  async entries(user: User, kind: 'reservation' | 'loan', admin: boolean) {
    if (admin) assertRole(user, 'admin')
    else assertRole(user, 'student')
    await this.expireDue()
    const table = kind === 'reservation' ? 'reservations' : 'loans'
    const query = admin
      ? `SELECT id FROM ${table} ORDER BY created_at DESC`
      : `SELECT id FROM ${table} WHERE user_id = $1 ORDER BY created_at DESC`
    const result = await this.db.query<{ id: string }>(query, admin ? [] : [user.id])
    const client = await this.db.transaction(async transaction => {
      const rows = []
      for (const entry of result.rows)
        rows.push(await this.getEntry(transaction, kind, entry.id, admin ? undefined : user.id))
      return rows
    })
    return client
  }

  private async expireDue() {
    await this.db.transaction(async client => {
      const pending = await client.query<{ id: string }>(
        "UPDATE reservations SET status = 'expired', version = version + 1 WHERE status = 'pending' AND starts_at <= now() RETURNING id",
      )
      void pending
      await client.query(
        "UPDATE reservations SET status = 'completed', version = version + 1 WHERE status = 'approved' AND ends_at <= now()",
      )
      await client.query(
        "UPDATE loans SET status = 'expired', version = version + 1 WHERE status = 'pending' AND starts_at <= now()",
      )
      const expiredLoans = await client.query<{ id: string }>(
        "UPDATE loans SET status = 'expired', version = version + 1 WHERE status = 'approved' AND ends_at <= now() RETURNING id",
      )
      for (const loan of expiredLoans.rows)
        await this.restoreLoanStock(client, loan.id, null, 'Préstamo vencido sin entrega.')
      await client.query(
        "UPDATE loans SET status = 'overdue', version = version + 1 WHERE status = 'delivered' AND ends_at <= now()",
      )
    })
  }

  async transition(user: User, kind: 'reservation' | 'loan', id: string, action: string, body: Record<string, unknown>, version?: string) {
    const adminAction = ['approve', 'reject', 'deliver', 'return'].includes(action)
    if (adminAction) assertRole(user, 'admin')
    else if (action === 'cancel') assertRole(user, 'student')
    else throw new NotFoundException('Acción no disponible.')
    const table = kind === 'reservation' ? 'reservations' : 'loans'
    return this.db.transaction(async client => {
      const selected = await client.query<QueryResultRow & { id: string; user_id: string; status: string; version: number; starts_at: Date; ends_at: Date }>(
        `SELECT * FROM ${table} WHERE id = $1 FOR UPDATE`,
        [id],
      )
      if (!selected.rowCount || (!adminAction && selected.rows[0].user_id !== user.id))
        throw new NotFoundException('Solicitud no encontrada.')
      const row = selected.rows[0]
      this.checkVersion(row.version, version)
      const now = Date.now()
      let next = ''
      let reason: string | null = null
      if (action === 'approve' && row.status === 'pending' && now < new Date(row.starts_at).getTime()) {
        if (kind === 'loan') await this.reserveLoanStock(client, id, user.id)
        next = 'approved'
      } else if (action === 'reject' && row.status === 'pending' && now < new Date(row.starts_at).getTime()) {
        reason = typeof body.reason === 'string' ? body.reason.trim() : ''
        if (reason.length < 2 || reason.length > 300) throw new BadRequestException('Indica el motivo del rechazo.')
        next = 'rejected'
      } else if (action === 'cancel' && row.status === 'pending' && now < new Date(row.starts_at).getTime()) {
        next = 'cancelled'
      } else if (action === 'cancel' && row.status === 'approved' && (kind === 'loan' || now < new Date(row.starts_at).getTime())) {
        if (kind === 'loan') await this.restoreLoanStock(client, id, user.id, 'Cancelación de préstamo aprobado.')
        next = 'cancelled'
      } else if (action === 'deliver' && kind === 'loan' && row.status === 'approved' && now >= new Date(row.starts_at).getTime() && now < new Date(row.ends_at).getTime()) {
        next = 'delivered'
      } else if (action === 'return' && kind === 'loan' && ['delivered', 'overdue'].includes(row.status)) {
        await this.restoreLoanStock(client, id, user.id, 'Devolución registrada.')
        next = 'returned'
      } else {
        throw new ConflictException('Acción incompatible con el estado o el horario.')
      }
      await client.query(`UPDATE ${table} SET status = $1, reason = $2, version = version + 1 WHERE id = $3`, [next, reason, id])
      await client.query('INSERT INTO audit (actor_id, action, target, result) VALUES ($1, $2, $3, $4)', [user.id, `${kind}.${action}`, id, 'success'])
      return this.getEntry(client, kind, id, adminAction ? undefined : user.id)
    })
  }

  private async reserveLoanStock(client: PoolClient, loanId: string, actorId: string) {
    const lines = await client.query<{ component_id: string; quantity: number }>(
      'SELECT component_id, quantity FROM loan_items WHERE loan_id = $1 ORDER BY component_id FOR UPDATE',
      [loanId],
    )
    for (const line of lines.rows) {
      const stock = await client.query<{ available: number; state: string }>(
        'SELECT available, state FROM assets WHERE id = $1 FOR UPDATE',
        [line.component_id],
      )
      if (!stock.rowCount || stock.rows[0].state !== 'active' || stock.rows[0].available < line.quantity)
        throw new ConflictException('Stock insuficiente para aprobar el préstamo.')
      await client.query('UPDATE assets SET available = available - $1, version = version + 1 WHERE id = $2', [line.quantity, line.component_id])
      await client.query(
        'INSERT INTO stock_movements (component_id, loan_id, delta, reason, actor_id) VALUES ($1, $2, $3, $4, $5)',
        [line.component_id, loanId, -line.quantity, 'Aprobación de préstamo.', actorId],
      )
    }
  }

  private async restoreLoanStock(client: PoolClient, loanId: string, actorId: string | null, reason: string) {
    const lines = await client.query<{ component_id: string; quantity: number }>(
      'SELECT component_id, quantity FROM loan_items WHERE loan_id = $1 ORDER BY component_id FOR UPDATE',
      [loanId],
    )
    for (const line of lines.rows) {
      const updated = await client.query(
        `UPDATE assets SET available = least(total, available + $1), version = version + 1
         WHERE id = $2 RETURNING id`,
        [line.quantity, line.component_id],
      )
      if (!updated.rowCount) throw new NotFoundException('Componente no encontrado.')
      await client.query(
        'INSERT INTO stock_movements (component_id, loan_id, delta, reason, actor_id) VALUES ($1, $2, $3, $4, $5)',
        [line.component_id, loanId, line.quantity, reason, actorId],
      )
    }
  }

  async listAudit(user: User) {
    assertRole(user, 'admin')
    const result = await this.db.query(
      `SELECT a.occurred_at AS at, coalesce(u.username, u.full_name, 'Sistema') AS actor,
         a.action, a.target, a.result FROM audit a LEFT JOIN accounts u ON u.id = a.actor_id
       ORDER BY a.occurred_at DESC LIMIT 500`,
    )
    return result.rows
  }

  private async writeAudit(actorId: string, action: string, target: string, result: string) {
    await this.db.query(
      'INSERT INTO audit (actor_id, action, target, result) VALUES ($1, $2, $3, $4)',
      [actorId, action, target, result],
    )
  }

  async saveAsset(user: User, kind: string, id: string | undefined, body: Record<string, unknown>, method: 'POST' | 'PATCH' | 'DELETE', version?: string) {
    assertRole(user, 'admin')
    if (!kinds.includes(kind as Kind)) throw new NotFoundException('Catálogo no encontrado.')
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : ''
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const location = typeof body.location === 'string' ? body.location.trim() : ''
    const details = typeof body.details === 'string' ? body.details.trim() : ''
    const category = typeof body.category === 'string' ? body.category.trim() : ''
    const capacity = Number(body.capacity ?? 1)
    const total = Number(body.total ?? 0)
    const threshold = Number(body.threshold ?? 0)
    const state = body.state === 'maintenance' ? 'maintenance' : 'active'

    return this.db.transaction(async client => {
      if (method === 'POST') {
        if (!code || !name || code.length > 40 || name.length > 160)
          throw new BadRequestException('Código y nombre son obligatorios.')
        if (kind !== 'laboratories' && !category) throw new BadRequestException('La categoría es obligatoria.')
        if (kind === 'laboratories' && (!Number.isSafeInteger(capacity) || capacity < 1))
          throw new BadRequestException('La capacidad no es válida.')
        if (kind === 'components' && (!Number.isSafeInteger(total) || total < 0 || !Number.isSafeInteger(threshold) || threshold < 0))
          throw new BadRequestException('Stock o umbral no válidos.')
        const result = await client.query<AssetRow>(
          `INSERT INTO assets (kind, code, name, location, capacity, details, category, available, total, threshold)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9) RETURNING *`,
          [kind, code, name, location, capacity, details, category, kind === 'components' ? total : 1, threshold],
        )
        await client.query('INSERT INTO audit (actor_id, action, target, result) VALUES ($1, $2, $3, $4)', [user.id, 'asset.create', result.rows[0].id, 'success'])
        return toAsset(result.rows[0])
      }
      const old = await client.query<AssetRow>('SELECT * FROM assets WHERE id = $1 AND kind = $2 FOR UPDATE', [id, kind])
      if (!old.rowCount) throw new NotFoundException('Recurso no encontrado.')
      this.checkVersion(old.rows[0].version, version)
      if (method === 'DELETE') {
        const assigned = kind === 'components'
          ? await client.query(
              `SELECT 1 FROM loans l JOIN loan_items li ON li.loan_id = l.id
               WHERE li.component_id = $1 AND l.status IN ('approved', 'delivered', 'overdue') LIMIT 1`,
              [id],
            )
          : await client.query(
              `SELECT 1 FROM reservations WHERE resource_id = $1 AND status IN ('pending', 'approved')
               AND ends_at > now() LIMIT 1`,
              [id],
            )
        if (assigned.rowCount || (kind === 'components' && old.rows[0].available !== old.rows[0].total))
          throw new ConflictException('No se puede retirar un recurso con asignaciones activas.')
        await client.query("UPDATE assets SET state = 'retired', version = version + 1 WHERE id = $1", [id])
        await client.query('INSERT INTO audit (actor_id, action, target, result) VALUES ($1, $2, $3, $4)', [user.id, 'asset.retire', id, 'success'])
        return { message: 'Recurso retirado.' }
      }
      if (state !== 'active') {
        const assignments = kind === 'components'
          ? await client.query(
              `SELECT 1 FROM loan_items li JOIN loans l ON l.id = li.loan_id
               WHERE li.component_id = $1 AND l.status IN ('pending', 'approved', 'delivered', 'overdue')
               LIMIT 1`,
              [id],
            )
          : await client.query(
              `SELECT 1 FROM reservations WHERE resource_id = $1 AND status IN ('pending', 'approved')
               AND ends_at > now() LIMIT 1`,
              [id],
            )
        if (assignments.rowCount)
          throw new ConflictException('No se puede cambiar el estado mientras el recurso tiene asignaciones vigentes.')
      }
      const changed = await client.query<AssetRow>(
        `UPDATE assets SET code = $1, name = $2, location = $3, capacity = $4, details = $5,
           category = $6, threshold = $7, state = $8, version = version + 1
         WHERE id = $9 AND kind = $10 RETURNING *`,
        [code || old.rows[0].code, name || old.rows[0].name, location, capacity,
          details, category, threshold, state, id, kind],
      )
      await client.query('INSERT INTO audit (actor_id, action, target, result) VALUES ($1, $2, $3, $4)', [user.id, 'asset.update', id, 'success'])
      return toAsset(changed.rows[0])
    }).catch(error => {
      if (typeof error === 'object' && error && 'code' in error && error.code === '23505')
        throw new ConflictException('El código ya está registrado.')
      throw error
    })
  }

  async adjustStock(user: User, id: string, body: Record<string, unknown>, version?: string) {
    assertRole(user, 'admin')
    const delta = Number(body.delta)
    const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
    if (!Number.isSafeInteger(delta) || delta === 0 || reason.length < 2 || reason.length > 300)
      throw new BadRequestException('Indica una variación entera y su motivo.')
    return this.db.transaction(async client => {
      const asset = await client.query<AssetRow>("SELECT * FROM assets WHERE id = $1 AND kind = 'components' FOR UPDATE", [id])
      if (!asset.rowCount) throw new NotFoundException('Componente no encontrado.')
      this.checkVersion(asset.rows[0].version, version)
      const nextTotal = asset.rows[0].total + delta
      const nextAvailable = asset.rows[0].available + delta
      if (nextAvailable < 0 || nextTotal < nextAvailable || nextTotal > 1_000_000)
        throw new ConflictException('El ajuste dejaría un stock no válido.')
      const changed = await client.query<AssetRow>(
        'UPDATE assets SET total = $1, available = $2, version = version + 1 WHERE id = $3 RETURNING *',
        [nextTotal, nextAvailable, id],
      )
      await client.query(
        'INSERT INTO stock_movements (component_id, delta, reason, actor_id) VALUES ($1, $2, $3, $4)',
        [id, delta, reason, user.id],
      )
      await client.query('INSERT INTO audit (actor_id, action, target, result) VALUES ($1, $2, $3, $4)', [user.id, 'stock.adjust', `${id}: ${reason}`, 'success'])
      return toAsset(changed.rows[0])
    })
  }
}
