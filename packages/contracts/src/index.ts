export type UUID = string
export type Instant = string
export type ResourceKind = 'laboratory' | 'equipment'
export type OperationalState = 'active' | 'maintenance' | 'retired'
export type ReservationStatus =
  'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired' | 'completed'
export type LoanStatus =
  Exclude<ReservationStatus, 'completed'> | 'delivered' | 'returned' | 'overdue'

export interface Applicant {
  fullName: string
  facultyId: UUID
  studentCode: string
  profileVersion: number
}
export interface Period {
  startsAt: Instant
  endsAt: Instant
}
export interface Application extends Period {
  applicant: Applicant
  purpose: string
  notes?: string
}
export interface CreateReservation extends Application {
  resourceId: UUID
}
export interface CreateLoan extends Application {
  items: { componentId: UUID; quantity: number }[]
}
type PrivateRecord<T, S> = T & {
  id: UUID
  userId: UUID
  applicant: Applicant & { facultyName: string }
  version: number
  status: S
}
export type Reservation = PrivateRecord<CreateReservation, ReservationStatus>
export type Loan = PrivateRecord<CreateLoan, LoanStatus>
export interface PublicBlock extends Period {
  state: 'free' | 'busy'
}
export interface Availability {
  resourceId: UUID
  blocks: PublicBlock[]
}
export type PublicInvalidation = {
  topic: 'availability' | 'catalog' | 'stock'
  resourceId: UUID
}
export interface Page<T> {
  items: T[]
  nextCursor: string | null
}
export interface ApiError {
  code: string
  message: string
  correlationId: UUID
  fields?: Record<string, string>
}

type ReservationEvent =
  'ReservationCreated' | 'ReservationApproved' | 'ReservationRejected' |
  'ReservationCancelled' | 'ReservationExpired' | 'ReservationCompleted'
type LoanEvent =
  'LoanRequested' | 'LoanApproved' | 'LoanRejected' | 'LoanCancelled' |
  'LoanDelivered' | 'LoanReturned' | 'LoanExpired' | 'LoanOverdue'

export type Payloads = {
  RegistrationRequested: { userId: UUID }
  ProfileCreated: { userId: UUID }
  ProfileRejected: { userId: UUID; code: 'INVALID_PROFILE' | 'DUPLICATE_CODE' }
  ResourceChangeRequested: {
    changeId: UUID
    resourceId: UUID
    kind: ResourceKind
    targetState: OperationalState
  }
  ResourceChangeResolved: {
    changeId: UUID
    resourceId: UUID
    accepted: boolean
    catalogVersion: number
  }
  ResourceUpdated: { resourceId: UUID }
  ComponentUpdated: { componentId: UUID }
  StockChanged: { componentId: UUID; available: number }
  StockLow: { componentId: UUID; available: number; threshold: number }
} & Record<ReservationEvent, Period & { userId: UUID; resourceId: UUID }>
  & Record<LoanEvent, Period & { userId: UUID }>

export type DomainEvent = {
  [K in keyof Payloads]: {
    eventId: UUID
    type: K
    schemaVersion: 1
    producer: string
    aggregateId: UUID
    aggregateVersion: number
    occurredAt: Instant
    correlationId: UUID
    causationId?: UUID
    payload: Payloads[K]
  }
}[keyof Payloads]

// Serialize only explicitly public fields, even when the source has extra keys.
export function publicBlock(source: PublicBlock): PublicBlock {
  const { startsAt, endsAt, state } = source
  const canonical = (value: string) =>
    typeof value === 'string' &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value
  if (!canonical(startsAt) || !canonical(endsAt) ||
      Date.parse(startsAt) >= Date.parse(endsAt) ||
      (state !== 'busy' && state !== 'free')) {
    throw new TypeError('Invalid public block')
  }
  return { startsAt, endsAt, state }
}
